# 🎙️ Whisper Diarization Web

In-browser multilingual speech recognition with word-level timestamps and speaker segmentation using Whisper Tiny model.

## Features

- ✨ **In-browser Processing**: No server needed, all processing happens in your browser
- 🌍 **Multilingual Support**: Supports multiple languages via Whisper
- 👥 **Speaker Diarization**: Automatic speaker segmentation
- ⏱️ **Word-level Timestamps**: Precise timing for each word
- 🔒 **Privacy-focused**: Audio never leaves your device

## Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Start Development Server

```bash
npm run dev
```

The app will be available at `http://localhost:5173`

## How to Test with Audio

### Option 1: Use Sample Audio Files

1. **Download a sample audio file** from:

   - [Free Music Archive](https://freemusicarchive.org/)
   - [BBC Sound Effects](https://sound-effects.bbcrewind.co.uk/)
   - Record your own using Voice Recorder on Windows

2. **Recommended test files**:
   - Podcasts with multiple speakers
   - Interview recordings
   - News broadcasts
   - Any `.mp3`, `.wav`, or `.m4a` file

### Option 2: Create Your Own Test Audio

**Windows (PowerShell):**

```powershell
# Record audio using Windows Voice Recorder
# Or use this PowerShell command to generate a test file
# (Requires FFmpeg installed)
ffmpeg -f lavfi -i "sine=frequency=1000:duration=5" -ac 2 test-audio.wav
```

### Option 3: Download Sample Test Files

Visit these sites for free test audio:

- https://www.voiptroubleshooter.com/open_speech/american.html
- https://filesamples.com/formats/mp3

## Testing Steps

1. **Launch the app**: Run `npm run dev`

2. **First load will download models** (~40MB):

   - Whisper Tiny model (~150MB)
   - This happens only once; models are cached

3. **Upload an audio file**:

   - Click "Choose Audio File"
   - Select an audio file (MP3, WAV, M4A, etc.)

4. **Click "Transcribe"**:

   - Wait for processing (varies by audio length)
   - See real-time progress updates

5. **View Results**:
   - Transcription appears with speaker labels
   - Each segment shows timestamps
   - Different speakers shown in different colors

## Tips for Best Results

- **Audio Quality**: Clear audio works best
- **File Size**: Start with files under 5 minutes for faster testing
- **Speakers**: Works best with 2-3 distinct speakers
- **Format**: WAV and MP3 work reliably
- **First Run**: First transcription takes longer (model loading)

## Technology Stack

- **React** - UI framework
- **Vite** - Build tool
- **@xenova/transformers** - Transformers.js for ML in browser
- **Whisper Tiny** - Speech recognition model
- **Web Workers** - Background processing

## Troubleshooting

### Models not loading?

- Check your internet connection (first time only)
- Clear browser cache and reload
- Ensure you have ~200MB free disk space

### Transcription fails?

- Try a different audio file
- Ensure audio file is not corrupted
- Check browser console for errors

### Performance issues?

- Use shorter audio clips for testing
- Close other browser tabs
- Ensure sufficient RAM available

## Browser Requirements

- Modern browser with Web Workers support
- Minimum 4GB RAM recommended
- Chrome, Edge, or Firefox recommended

## License

MIT
