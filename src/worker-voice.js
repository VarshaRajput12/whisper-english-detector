// Accurate Whisper Diarization Worker using CDN
import { pipeline } from "https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2";

console.log("[Worker] Starting...");

let transcriber = null;

async function loadModel() {
  if (!transcriber) {
    console.log("[Worker] Loading model: Xenova/whisper-small.en");
    self.postMessage({ type: "loading", data: "Loading Whisper model..." });
    transcriber = await pipeline(
      "automatic-speech-recognition",
      "Xenova/whisper-small.en",
      { quantized: true }
    );
    console.log("[Worker] Model loaded successfully: whisper-small.en");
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

  if (segment.length < 1600) return null;

  // Calculate RMS energy
  let energy = 0;
  for (let i = 0; i < segment.length; i++) {
    energy += segment[i] * segment[i];
  }
  energy = Math.sqrt(energy / segment.length);

  // Zero crossing rate
  let zcr = 0;
  for (let i = 1; i < segment.length; i++) {
    if (
      (segment[i] >= 0 && segment[i - 1] < 0) ||
      (segment[i] < 0 && segment[i - 1] >= 0)
    ) {
      zcr++;
    }
  }
  zcr = zcr / segment.length;

  // Simplified pitch detection using autocorrelation
  let pitch = 0;
  const minLag = Math.floor(sampleRate / 400);
  const maxLag = Math.floor(sampleRate / 80);
  let maxCorr = 0;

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

  // Calculate spectral features (frequency distribution)
  const numBands = 5;
  const bandSize = Math.floor(segment.length / numBands);
  const bandEnergies = [];

  for (let b = 0; b < numBands; b++) {
    let bandEnergy = 0;
    const start = b * bandSize;
    const end = Math.min(start + bandSize, segment.length);
    for (let i = start; i < end; i++) {
      bandEnergy += Math.abs(segment[i]);
    }
    bandEnergies.push(bandEnergy / (end - start));
  }

  return { energy, zcr, pitch, bandEnergies };
}

// Calculate similarity between two feature sets
function calculateSimilarity(f1, f2) {
  if (!f1 || !f2) return 0;

  let similarity = 0;
  let totalWeight = 0;

  // Pitch similarity (most important for speaker identity)
  if (f1.pitch > 0 && f2.pitch > 0) {
    const pitchRatio =
      Math.min(f1.pitch, f2.pitch) / Math.max(f1.pitch, f2.pitch);
    const pitchDiff = Math.abs(f1.pitch - f2.pitch);
    // Use both ratio and absolute difference
    const pitchSim = pitchRatio * Math.exp(-pitchDiff / 50);
    similarity += pitchSim * 0.35;
    totalWeight += 0.35;
  }

  // Energy similarity (log scale)
  const energyDiff = Math.abs(f1.energy - f2.energy);
  const energySim = Math.exp(-energyDiff / 2);
  similarity += energySim * 0.15;
  totalWeight += 0.15;

  // ZCR similarity
  const zcrDiff = Math.abs(f1.zcr - f2.zcr);
  const zcrSim = Math.exp(-zcrDiff * 200);
  similarity += zcrSim * 0.15;
  totalWeight += 0.15;

  // Band energies similarity (formant-like features)
  if (f1.bandEnergies && f2.bandEnergies) {
    let bandSim = 0;
    for (let i = 0; i < f1.bandEnergies.length; i++) {
      const diff = Math.abs(f1.bandEnergies[i] - f2.bandEnergies[i]);
      bandSim += Math.exp(-diff / 0.02);
    }
    bandSim /= f1.bandEnergies.length;
    similarity += bandSim * 0.35;
    totalWeight += 0.35;
  }

  return totalWeight > 0 ? similarity / totalWeight : 0;
}

// Detect speakers using advanced clustering
function detectSpeakers(chunks, audioData) {
  if (!chunks || chunks.length === 0) return [];

  console.log(`[Worker] Analyzing ${chunks.length} words`);

  const phrases = [];
  const MIN_PHRASE_DURATION = 0.5; // seconds
  const MAX_PHRASE_DURATION = 3.0; // seconds

  // Create phrases with adaptive sizing based on pauses
  let currentPhrase = [];
  for (let i = 0; i < chunks.length; i++) {
    const word = chunks[i];
    if (!word.timestamp || word.timestamp.length < 2) continue;

    currentPhrase.push(word);

    // Check if we should end the phrase
    const phraseDuration = word.timestamp[1] - currentPhrase[0].timestamp[0];
    const nextWordGap =
      i < chunks.length - 1 && chunks[i + 1].timestamp
        ? chunks[i + 1].timestamp[0] - word.timestamp[1]
        : 0;

    // End phrase if: duration is sufficient AND (gap is large OR max duration reached OR last word)
    if (
      phraseDuration >= MIN_PHRASE_DURATION &&
      (nextWordGap > 0.3 ||
        phraseDuration >= MAX_PHRASE_DURATION ||
        i === chunks.length - 1)
    ) {
      const startTime = currentPhrase[0].timestamp[0];
      const endTime = currentPhrase[currentPhrase.length - 1].timestamp[1];
      const features = extractFeatures(audioData, startTime, endTime);

      if (features) {
        phrases.push({
          words: currentPhrase,
          startTime,
          endTime,
          features,
          speaker: -1,
        });
      }
      currentPhrase = [];
    }
  }

  // console.log(`[Worker] Created ${phrases.length} phrases`);

  // Log phrase features for debugging
  // if (phrases.length > 0) {
  //   // console.log("[Worker] Sample phrase features:");
  //   for (let i = 0; i < Math.min(5, phrases.length); i++) {
  //     console.log(
  //       `  Phrase ${i}: Pitch=${phrases[i].features.pitch.toFixed(
  //         1
  //       )}Hz, Energy=${phrases[i].features.energy.toFixed(2)}, ZCR=${phrases[
  //         i
  //       ].features.zcr.toFixed(4)}`
  //     );
  //   }
  // }

  const speakers = [];
  const SIMILARITY_THRESHOLD = 0.3; // Very aggressive threshold
  const MIN_PITCH_DIFF = 20; // Minimum Hz to force different speaker

  // First pass: assign phrases to speakers
  for (const phrase of phrases) {
    let bestSpeaker = -1;
    let bestSimilarity = SIMILARITY_THRESHOLD;

    for (let s = 0; s < speakers.length; s++) {
      const similarity = calculateSimilarity(
        phrase.features,
        speakers[s].avgFeatures
      );
      // console.log(
      //   `[Worker] Comparing phrase (Pitch=${phrase.features.pitch.toFixed(
      //     1
      //   )}Hz) to Speaker ${s} (Pitch=${speakers[s].avgFeatures.pitch.toFixed(
      //     1
      //   )}Hz): similarity=${similarity.toFixed(3)}`
      // );
      if (similarity > bestSimilarity) {
        bestSimilarity = similarity;
        bestSpeaker = s;
      }
    }

    // Force new speaker if pitch is significantly different
    if (
      phrase.features.pitch > 0 &&
      bestSpeaker !== -1 &&
      speakers[bestSpeaker].avgFeatures.pitch > 0
    ) {
      const pitchDiff = Math.abs(
        phrase.features.pitch - speakers[bestSpeaker].avgFeatures.pitch
      );

      // Force different speaker if pitch differs by more than MIN_PITCH_DIFF
      if (pitchDiff > MIN_PITCH_DIFF) {
        // console.log(
        //   `[Worker] Pitch diff too large (${pitchDiff.toFixed(
        //     1
        //   )}Hz), forcing new speaker`
        // );
        bestSpeaker = -1;
      }
    }

    if (bestSpeaker === -1) {
      // Create new speaker
      phrase.speaker = speakers.length;
      speakers.push({
        id: speakers.length,
        avgFeatures: { ...phrase.features },
        phrases: [phrase],
        count: 1,
      });
      // console.log(
      //   `[Worker] ✓ New Speaker ${
      //     phrase.speaker
      //   } - Pitch: ${phrase.features.pitch.toFixed(
      //     1
      //   )}Hz, Energy: ${phrase.features.energy.toFixed(3)}`
      // );
    } else {
      // Assign to existing speaker
      phrase.speaker = bestSpeaker;
      const speaker = speakers[bestSpeaker];
      speaker.phrases.push(phrase);

      // Update running average with lower learning rate for stability
      const alpha = 0.15;
      speaker.avgFeatures.pitch =
        speaker.avgFeatures.pitch * (1 - alpha) + phrase.features.pitch * alpha;
      speaker.avgFeatures.energy =
        speaker.avgFeatures.energy * (1 - alpha) +
        phrase.features.energy * alpha;
      speaker.avgFeatures.zcr =
        speaker.avgFeatures.zcr * (1 - alpha) + phrase.features.zcr * alpha;

      if (speaker.avgFeatures.bandEnergies && phrase.features.bandEnergies) {
        for (let i = 0; i < speaker.avgFeatures.bandEnergies.length; i++) {
          speaker.avgFeatures.bandEnergies[i] =
            speaker.avgFeatures.bandEnergies[i] * (1 - alpha) +
            phrase.features.bandEnergies[i] * alpha;
        }
      }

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
    // console.log(`[Worker] Processing ${audioData.length} samples`);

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
  } else if (type === "load") {
    await loadModel();
  }
});
