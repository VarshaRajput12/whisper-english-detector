# Project Flow - Simple Explanation 🎯

A beginner-friendly guide to how this Whisper speaker diarization project works.

---

## 🎬 What This Project Does

**Input:** Audio file with multiple people talking  
**Output:** Text transcript showing who said what

Example:

```
SPEAKER_0: Hello, how are you doing today?
SPEAKER_1: I'm doing great, thanks for asking!
SPEAKER_0: That's wonderful to hear.
```

---

## 🔧 Technologies Used

| Technology           | Purpose                              |
| -------------------- | ------------------------------------ |
| **React + Vite**     | Web app framework (UI)               |
| **Transformers.js**  | Runs AI in browser                   |
| **Whisper Tiny**     | Speech-to-text AI model              |
| **Web Worker**       | Background processing                |
| **Custom Algorithm** | Speaker detection via voice analysis |

---

## 📊 Complete Flow (Step-by-Step)

### 🔵 Phase 1: Setup & Loading

```
1. User opens the app
   ↓
2. React app loads in browser
   ↓
3. Web Worker starts in background
   ↓
4. Worker imports Transformers.js from CDN
   ↓
Ready to process audio!
```

---

### 🟢 Phase 2: Audio Upload & Transcription

```
1. User uploads audio file (MP3, WAV, etc.)
   ↓
2. Browser decodes audio → Float32Array (raw numbers)
   ↓
3. Worker downloads Whisper model (first time only, ~75MB)
   ↓
4. Whisper processes audio in 30-second chunks
   ↓
5. Returns word-by-word transcript with timestamps

Example output:
[
  { text: "Hello", timestamp: [0.0, 0.5] },
  { text: "there", timestamp: [0.5, 0.8] },
  { text: "how", timestamp: [0.8, 1.1] },
  ...
]
```

---

### 🟡 Phase 3: Speaker Detection (4 Steps)

#### **STEP 1: Group Words into Phrases**

```
Individual words → Phrases (3-12 words each)

Why? Need enough audio to analyze voice characteristics.

Word chunks:
["Hello", "there", "how", "are", "you", "doing", "today"]
         ↓
Phrase:
"Hello there how are you doing today"
```

#### **STEP 2: Extract Voice Features**

```
For each phrase, analyze audio to get "voice fingerprint":

Raw Audio Samples → Voice Features
                    ├─ Pitch (85-255 Hz) - high/low voice
                    ├─ Energy (0.01-0.1) - loudness
                    ├─ ZCR (0.01-0.5) - voice texture
                    └─ Centroid (0.1-0.8) - brightness

Example:
Phrase: "Hello there how are you"
Features: { pitch: 180Hz, energy: 0.03, zcr: 0.12, centroid: 0.45 }
```

#### **STEP 3: Compare & Cluster Speakers**

```
For each phrase:
  1. Compare voice features with known speakers
  2. Calculate "distance" (how different the voices are)
  3. Decision:
     - Distance < 1.2 → Same speaker ✓
     - Distance ≥ 1.2 → New speaker! Create SPEAKER_N

Example:
Phrase 1: pitch=180Hz → SPEAKER_0 (new)
Phrase 2: pitch=182Hz → SPEAKER_0 (similar, distance=0.23)
Phrase 3: pitch=240Hz → SPEAKER_1 (new, distance=1.67)
Phrase 4: pitch=181Hz → SPEAKER_0 (similar, distance=0.19)
```

**The Magic Formula:**

```javascript
distance = (pitchDiff × 2.0) + (energyDiff × 1.5) +
           (zcrDiff × 1.0) + (centroidDiff × 0.5)

// Pitch is most important (×2.0) because men vs women
// have very different pitch ranges
```

#### **STEP 4: Merge & Display**

```
Consecutive phrases from same speaker → Merged segments

Before:
SPEAKER_0: "Hello there"
SPEAKER_0: "how are you"
SPEAKER_1: "I'm fine"
SPEAKER_0: "That's great"

After merging:
SPEAKER_0: "Hello there how are you"
SPEAKER_1: "I'm fine"
SPEAKER_0: "That's great"

Then send to UI for display!
```

---

## 🎨 Visual Flow Diagram

```
┌─────────────────────────────────────────────────────────┐
│                    USER UPLOADS AUDIO                    │
└─────────────────────┬───────────────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────────────┐
│  STEP 1: Decode Audio to Float32Array                   │
│  [0.01, 0.23, 0.45, -0.12, ...]                        │
└─────────────────────┬───────────────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────────────┐
│  STEP 2: Whisper AI Transcription                       │
│  Audio → Words with timestamps                          │
│  ["Hello" @0.0s, "there" @0.5s, ...]                   │
└─────────────────────┬───────────────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────────────┐
│  STEP 3: Group into Phrases                             │
│  Words → Phrases (3-12 words)                           │
│  ["Hello there how are you doing today"]               │
└─────────────────────┬───────────────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────────────┐
│  STEP 4: Extract Voice Features                         │
│  Phrase → {pitch, energy, zcr, centroid}               │
└─────────────────────┬───────────────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────────────┐
│  STEP 5: Compare & Assign Speakers                      │
│  Calculate distance → Same or new speaker?              │
└─────────────────────┬───────────────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────────────┐
│  STEP 6: Merge & Display                                │
│  SPEAKER_0: Hello there how are you doing today?       │
│  SPEAKER_1: I'm doing great, thanks!                   │
└─────────────────────────────────────────────────────────┘
```

---

## 🔑 Key Concepts Explained

### What is a "Web Worker"?

Think of it as a **separate helper** that does heavy work in the background so the UI doesn't freeze.

```
Main Thread (UI)         Web Worker (Background)
     │                          │
     │─── Send audio ──────────>│
     │                          │ (Processing...)
     │<── Progress: 25% ────────│
     │                          │ (Processing...)
     │<── Progress: 50% ────────│
     │                          │ (Processing...)
     │<── Results ──────────────│
     │                          │
Display results!
```

### What is "Float32Array"?

An efficient array of decimal numbers representing sound waves.

```javascript
// 1 second of audio at 16kHz = 16,000 numbers
Float32Array(16000) [0.0, 0.012, 0.034, -0.023, ...]
                     │     │      │       │
                  silence  quiet  louder  quiet
```

### What is "Pitch"?

How high or low a voice sounds (measured in Hz - cycles per second).

```
Deep male voice:   85-180 Hz  🔉
Average male:      110-180 Hz 🔊
Female voice:      165-255 Hz 🔊
High female:       200-300 Hz 🔉
```

### Why 30-second chunks?

- Long audio files would crash the browser
- Smaller chunks process faster
- 5-second overlap prevents cutting words in half

---

## 🎯 The Speaker Detection Algorithm (Simplified)

```javascript
// Imagine 3 phrases from audio:

Phrase 1: { text: "Hello there", pitch: 180, energy: 0.03 }
Phrase 2: { text: "How are you", pitch: 240, energy: 0.02 }
Phrase 3: { text: "I'm fine", pitch: 182, energy: 0.03 }

// Algorithm thinks:

Phrase 1: No speakers yet → Create SPEAKER_0
          SPEAKER_0 = {pitch: 180, energy: 0.03}

Phrase 2: Compare with SPEAKER_0
          Pitch diff: |240-180|/180 = 0.33
          Energy diff: |0.02-0.03|/0.03 = 0.33
          Distance = 0.33×2 + 0.33×1.5 = 1.16
          Distance < 1.2 → SAME! Assign to SPEAKER_0
          Wait... that seems wrong! 🤔
          (Shows the algorithm isn't perfect)

Phrase 3: Compare with SPEAKER_0
          Pitch diff: |182-180|/180 = 0.01
          Energy diff: |0.03-0.03|/0.03 = 0.00
          Distance = 0.01×2 + 0.00×1.5 = 0.02
          Distance < 1.2 → SPEAKER_0 ✓
```

**Note:** This acoustic-based method isn't perfect but works well for distinct voices!

---

## 🚀 Performance Details

| Metric               | Value                          |
| -------------------- | ------------------------------ |
| **Model size**       | ~75 MB (Whisper Tiny)          |
| **First load time**  | 10-30 seconds (download model) |
| **Subsequent loads** | Instant (cached)               |
| **Processing speed** | ~2-5x real-time\*              |
| **Audio format**     | MP3, WAV, M4A, etc.            |
| **Max audio length** | No limit (processes in chunks) |

\*Example: 60-second audio processes in ~12-30 seconds

---

## 💡 Limitations & Why

| Limitation                   | Reason                                             |
| ---------------------------- | -------------------------------------------------- |
| Can't identify WHO (names)   | No voice database, only detects "different voices" |
| May confuse similar voices   | Uses acoustic features, not true voice recognition |
| Works best with 2-3 speakers | More speakers = more confusion                     |
| Needs clear audio            | Background noise affects features                  |
| English only                 | Using Whisper Tiny English model                   |

---

## 🎓 Summary in 3 Sentences

1. **Whisper AI** transcribes audio into words with timestamps
2. **Voice analysis** extracts features (pitch, energy, etc.) from phrases
3. **Clustering algorithm** groups similar voices together as the same speaker

**The magic:** All this runs **in your browser** with no server needed! 🎉

---

## 📁 File Structure

```
src/
├── App.jsx              → Main UI (upload button, display results)
├── worker-voice.js      → Background processing (THIS FILE!)
│                          - Loads Whisper
│                          - Transcribes audio
│                          - Detects speakers
│                          - Sends results to UI
└── main.jsx             → App entry point
```

---

## 🔍 Want to Learn More?

Check out:

- `HOW_IT_WORKS.md` - Technical deep dive
- `worker-voice.js` - Actual code with comments
- Browser Console (F12) - See real-time processing logs

---

**Built with:** React, Vite, Transformers.js, Whisper AI  
**Runs:** 100% in browser, no server required!  
**Privacy:** Audio never leaves your computer 🔒
