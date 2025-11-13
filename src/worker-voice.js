// Accurate Whisper Diarization Worker using CDN
import { pipeline } from "https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2";

console.log("[Worker] Starting...");

let transcriber = null;

async function loadModel() {
  if (!transcriber) {
    self.postMessage({ type: "loading", data: "Loading Whisper model..." });
    transcriber = await pipeline(
      "automatic-speech-recognition",
      "Xenova/whisper-base.en",
      { quantized: true }
    );
    self.postMessage({ type: "loaded", data: "Model loaded" });
  }
  return transcriber;
}

// Extract audio features for speaker identification
function extractFeatures(audioData, startTime, endTime) {
  const sampleRate = 16000;
  const startSample = Math.floor(startTime * sampleRate);
  const endSample = Math.floor(endTime * sampleRate);
  const segment = audioData.slice(
    startSample,
    Math.min(endSample, audioData.length)
  );

  if (segment.length < 800) return null;

  // 1. Energy (RMS)
  let energy = 0;
  for (let i = 0; i < segment.length; i++) {
    energy += segment[i] * segment[i];
  }
  energy = Math.sqrt(energy / segment.length);

  // 2. Zero Crossing Rate
  let zcr = 0;
  for (let i = 1; i < segment.length; i++) {
    if (
      (segment[i] >= 0 && segment[i - 1] < 0) ||
      (segment[i] < 0 && segment[i - 1] >= 0)
    ) {
      zcr++;
    }
  }
  zcr /= segment.length;

  // 3. Pitch estimation
  let pitch = 0;
  let maxCorr = -1;
  const minLag = Math.floor(sampleRate / 400);
  const maxLag = Math.floor(sampleRate / 80);

  for (let lag = minLag; lag < Math.min(maxLag, segment.length / 2); lag++) {
    let corr = 0;
    for (let i = 0; i < segment.length - lag; i++) {
      corr += segment[i] * segment[i + lag];
    }
    if (corr > maxCorr) {
      maxCorr = corr;
      pitch = sampleRate / lag;
    }
  }

  // 4. Spectral centroid
  let centroid = 0;
  let totalWeight = 0;
  for (let i = 0; i < Math.min(segment.length, 4000); i++) {
    const weight = Math.abs(segment[i]);
    centroid += i * weight;
    totalWeight += weight;
  }
  centroid =
    totalWeight > 0
      ? (centroid / totalWeight) * (sampleRate / segment.length)
      : 0;

  return { energy, zcr, pitch, centroid };
}

// Calculate similarity between two feature sets
function calculateSimilarity(f1, f2) {
  if (!f1 || !f2 || f1.pitch === 0 || f2.pitch === 0) return 0;

  const pitchDiff = Math.abs(f1.pitch - f2.pitch);
  const pitchSim = Math.max(0, 1 - pitchDiff / 80);

  const energyRatio =
    Math.min(f1.energy, f2.energy) / Math.max(f1.energy, f2.energy);

  const zcrDiff = Math.abs(f1.zcr - f2.zcr);
  const zcrSim = Math.max(0, 1 - zcrDiff * 1000);

  const centroidDiff = Math.abs(f1.centroid - f2.centroid);
  const centroidSim = Math.max(0, 1 - centroidDiff / 1000);

  return (
    pitchSim * 0.5 + energyRatio * 0.2 + zcrSim * 0.15 + centroidSim * 0.15
  );
}

// Detect speakers using advanced clustering
function detectSpeakers(chunks, audioData) {
  if (!chunks || chunks.length === 0) return [];

  console.log(`[Worker] Analyzing ${chunks.length} words`);

  const phrases = [];
  const PHRASE_SIZE = 6;

  for (let i = 0; i < chunks.length; i += PHRASE_SIZE) {
    const phraseWords = chunks.slice(
      i,
      Math.min(i + PHRASE_SIZE, chunks.length)
    );
    if (phraseWords.length === 0) continue;

    const startTime = phraseWords[0].timestamp[0];
    const endTime = phraseWords[phraseWords.length - 1].timestamp[1];

    const features = extractFeatures(audioData, startTime, endTime);
    if (!features || features.pitch === 0) continue;

    phrases.push({
      words: phraseWords,
      startTime,
      endTime,
      features,
      speaker: -1,
    });
  }

  console.log(`[Worker] Created ${phrases.length} phrases`);

  const speakers = [];
  const SIMILARITY_THRESHOLD = 0.65;

  for (const phrase of phrases) {
    let bestSpeaker = -1;
    let bestSimilarity = SIMILARITY_THRESHOLD;

    for (let s = 0; s < speakers.length; s++) {
      const similarity = calculateSimilarity(
        phrase.features,
        speakers[s].avgFeatures
      );
      if (similarity > bestSimilarity) {
        bestSimilarity = similarity;
        bestSpeaker = s;
      }
    }

    if (bestSpeaker === -1) {
      phrase.speaker = speakers.length;
      speakers.push({
        id: speakers.length,
        avgFeatures: { ...phrase.features },
        count: 1,
      });
      console.log(
        `[Worker] Speaker ${
          phrase.speaker
        } - Pitch: ${phrase.features.pitch.toFixed(1)}Hz`
      );
    } else {
      phrase.speaker = bestSpeaker;
      const speaker = speakers[bestSpeaker];
      const alpha = 1 / (speaker.count + 1);
      speaker.avgFeatures.pitch =
        speaker.avgFeatures.pitch * (1 - alpha) + phrase.features.pitch * alpha;
      speaker.avgFeatures.energy =
        speaker.avgFeatures.energy * (1 - alpha) +
        phrase.features.energy * alpha;
      speaker.avgFeatures.zcr =
        speaker.avgFeatures.zcr * (1 - alpha) + phrase.features.zcr * alpha;
      speaker.avgFeatures.centroid =
        speaker.avgFeatures.centroid * (1 - alpha) +
        phrase.features.centroid * alpha;
      speaker.count++;
    }
  }

  console.log(`[Worker] Detected ${speakers.length} speakers`);

  const result = [];
  for (const phrase of phrases) {
    const speakerLabel = `SPEAKER_${String(phrase.speaker).padStart(2, "0")}`;
    for (const word of phrase.words) {
      result.push({
        text: word.text,
        timestamp: word.timestamp,
        speaker: speakerLabel,
      });
    }
  }

  return result;
}

async function transcribe(audioData) {
  try {
    const model = await loadModel();

    self.postMessage({ type: "progress", data: "Transcribing audio..." });
    console.log(`[Worker] Processing ${audioData.length} samples`);

    const output = await model(audioData, {
      return_timestamps: "word",
      chunk_length_s: 30,
      stride_length_s: 5,
    });

    if (!output || !output.chunks || output.chunks.length === 0) {
      throw new Error("No transcription output");
    }

    console.log(`[Worker] Transcribed ${output.chunks.length} words`);

    self.postMessage({ type: "progress", data: "Detecting speakers..." });
    const wordsWithSpeakers = detectSpeakers(output.chunks, audioData);

    const uniqueSpeakers = new Set(wordsWithSpeakers.map((w) => w.speaker));
    console.log(
      `[Worker] Result: ${uniqueSpeakers.size} speakers, ${wordsWithSpeakers.length} words`
    );

    self.postMessage({
      type: "result",
      data: { text: output.text, chunks: wordsWithSpeakers },
    });

    self.postMessage({ type: "complete", data: null });
  } catch (error) {
    console.error("[Worker] Error:", error);
    self.postMessage({ type: "error", data: error.message });
  }
}

self.addEventListener("message", async (event) => {
  const { type, audio } = event.data;
  if (type === "transcribe") {
    const audioData = new Float32Array(audio);
    console.log(`[Worker] Received audio: ${audioData.length} samples`);
    await transcribe(audioData);
  }
});
