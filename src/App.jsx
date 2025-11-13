import { useState, useRef, useEffect } from 'react'
import './App.css'

function App() {
  const [isLoading, setIsLoading] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [transcription, setTranscription] = useState([])
  const [progress, setProgress] = useState(null)
  const [audioFile, setAudioFile] = useState(null)
  const [error, setError] = useState(null)
  const workerRef = useRef(null)

  useEffect(() => {
    // Create web worker for transcription
    workerRef.current = new Worker(new URL('./worker-voice.js', import.meta.url), {
      type: 'module'
    })

    workerRef.current.onmessage = (e) => {
      const { type, data } = e.data
      console.log('[App] Received message from worker:', type, data)

      switch (type) {
        case 'loading':
          setIsLoading(true)
          setProgress(data)
          break
        case 'loaded':
          setIsLoading(false)
          break
        case 'progress':
          setProgress(data)
          break
        case 'result':
          console.log('[App] Adding transcription result:', data)
          // data contains { text, chunks, segments }
          if (data.chunks && data.chunks.length > 0) {
            // If segments exist, use them for speaker assignment
            let wordsWithSpeakers = data.chunks
            
            if (data.segments && data.segments.length > 0) {
              // Assign speakers based on pyannote segments
              wordsWithSpeakers = data.chunks.map(word => {
                const wordStart = word.timestamp?.[0] || 0
                const wordEnd = word.timestamp?.[1] || wordStart
                const wordMid = (wordStart + wordEnd) / 2
                
                const segment = data.segments.find(seg => 
                  wordMid >= seg.start && wordMid <= seg.end
                )
                
                return {
                  ...word,
                  speaker: segment ? segment.label : (word.speaker || 'SPEAKER_00')
                }
              })
            }
            
            // Group consecutive words by speaker
            const groupedSegments = []
            let currentSegment = null
            
            for (const word of wordsWithSpeakers) {
              if (!currentSegment || currentSegment.speaker !== word.speaker) {
                if (currentSegment) groupedSegments.push(currentSegment)
                currentSegment = {
                  speaker: word.speaker || 'SPEAKER_00',
                  text: word.text,
                  start: word.timestamp?.[0] || 0,
                  end: word.timestamp?.[1] || 0
                }
              } else {
                currentSegment.text += ' ' + word.text
                currentSegment.end = word.timestamp?.[1] || currentSegment.end
              }
            }
            if (currentSegment) groupedSegments.push(currentSegment)
            
            console.log(`[App] Created ${groupedSegments.length} speaker segments`)
            setTranscription(groupedSegments)
          }
          break
        case 'complete':
          console.log('[App] Transcription complete')
          setIsProcessing(false)
          setProgress(null)
          break
        case 'error':
          console.error('[App] Error from worker:', data)
          setError(data)
          setIsProcessing(false)
          setIsLoading(false)
          break
      }
    }

    workerRef.current.onerror = (error) => {
      console.error('[App] Worker error:', error)
      setError('Worker error: ' + error.message)
      setIsProcessing(false)
      setIsLoading(false)
    }

    return () => {
      workerRef.current?.terminate()
    }
  }, [])

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    if (file) {
      setAudioFile(file)
      setTranscription([])
      setError(null)
    }
  }

  const handleTestSample = async () => {
    setIsProcessing(true)
    setTranscription([])
    setError(null)

    try {
      // Generate a simple test audio using Web Audio API
      console.log('[App] Generating test audio...')
      
      // Create an audio context
      const audioContext = new (window.AudioContext || window.webkitAudioContext)()
      const sampleRate = audioContext.sampleRate
      const duration = 3 // 3 seconds
      const numSamples = sampleRate * duration
      
      // Create a buffer
      const audioBuffer = audioContext.createBuffer(1, numSamples, sampleRate)
      const channelData = audioBuffer.getChannelData(0)
      
      // Generate a simple tone (440 Hz - A note)
      const frequency = 440
      for (let i = 0; i < numSamples; i++) {
        channelData[i] = Math.sin(2 * Math.PI * frequency * i / sampleRate) * 0.3
      }
      
      // Convert to WAV format
      const wavBlob = audioBufferToWav(audioBuffer)
      const arrayBuffer = await wavBlob.arrayBuffer()
      
      console.log('[App] Test audio generated:', arrayBuffer.byteLength, 'bytes')
      
      // Send to worker
      workerRef.current.postMessage({
        type: 'transcribe',
        audio: arrayBuffer,
        fileName: 'test-tone.wav',
        mimeType: 'audio/wav'
      })
    } catch (err) {
      console.error('[App] Error generating test audio:', err)
      setError('Failed to generate test audio. Please upload your own audio file.')
      setIsProcessing(false)
    }
  }
  
  // Helper function to convert AudioBuffer to WAV
  const audioBufferToWav = (buffer) => {
    const numChannels = buffer.numberOfChannels
    const sampleRate = buffer.sampleRate
    const format = 1 // PCM
    const bitDepth = 16
    
    const bytesPerSample = bitDepth / 8
    const blockAlign = numChannels * bytesPerSample
    
    const data = buffer.getChannelData(0)
    const dataLength = data.length * bytesPerSample
    const bufferLength = 44 + dataLength
    
    const arrayBuffer = new ArrayBuffer(bufferLength)
    const view = new DataView(arrayBuffer)
    
    // Write WAV header
    const writeString = (offset, string) => {
      for (let i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i))
      }
    }
    
    writeString(0, 'RIFF')
    view.setUint32(4, bufferLength - 8, true)
    writeString(8, 'WAVE')
    writeString(12, 'fmt ')
    view.setUint32(16, 16, true)
    view.setUint16(20, format, true)
    view.setUint16(22, numChannels, true)
    view.setUint32(24, sampleRate, true)
    view.setUint32(28, sampleRate * blockAlign, true)
    view.setUint16(32, blockAlign, true)
    view.setUint16(34, bitDepth, true)
    writeString(36, 'data')
    view.setUint32(40, dataLength, true)
    
    // Write audio data
    let offset = 44
    for (let i = 0; i < data.length; i++) {
      const sample = Math.max(-1, Math.min(1, data[i]))
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true)
      offset += 2
    }
    
    return new Blob([arrayBuffer], { type: 'audio/wav' })
  }

  const handleTranscribe = async () => {
    if (!audioFile) return

    setIsProcessing(true)
    setTranscription([])
    setError(null)

    try {
      console.log('[App] Processing file:', audioFile.name, audioFile.type, audioFile.size)
      
      // Read file as ArrayBuffer
      const arrayBuffer = await audioFile.arrayBuffer()
      
      console.log('[App] ArrayBuffer size:', arrayBuffer.byteLength)
      console.log('[App] Decoding audio with AudioContext...')
      
      // Decode audio to Float32Array in main thread (where AudioContext is available)
      const audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 })
      const audioBuffer = await audioContext.decodeAudioData(arrayBuffer)
      const audioData = audioBuffer.getChannelData(0)
      
      console.log('[App] Audio decoded to Float32Array:', audioData.length, 'samples')
      
      // Send decoded audio data to worker
      workerRef.current.postMessage({
        type: 'transcribe',
        audio: audioData.buffer, // Send the underlying ArrayBuffer
        fileName: audioFile.name,
        mimeType: audioFile.type,
        isDecoded: true // Flag to indicate this is already decoded
      })
    } catch (err) {
      console.error('[App] Error:', err)
      setError(err.message)
      setIsProcessing(false)
    }
  }

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  const getSpeakerColor = (speaker) => {
    if (!speaker) return '#3b82f6'
    const colors = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899']
    const index = parseInt(speaker.replace('SPEAKER_', '')) || 0
    return colors[index % colors.length]
  }

  return (
    <div className="app">
      <header>
        <h1>🎙️ Whisper Diarization Web</h1>
        <p>In-browser multilingual speech recognition with speaker segmentation</p>
      </header>

      <main>
        <div className="upload-section">
          <input
            type="file"
            accept="audio/*"
            onChange={handleFileChange}
            disabled={isLoading || isProcessing}
            id="audio-upload"
          />
          <label htmlFor="audio-upload" className="file-label">
            {audioFile ? audioFile.name : 'Choose Audio File'}
          </label>

          <button
            onClick={handleTranscribe}
            disabled={!audioFile || isLoading || isProcessing}
            className="transcribe-btn"
          >
            {isProcessing ? 'Processing...' : 'Transcribe'}
          </button>

          <button
            onClick={handleTestSample}
            disabled={isLoading || isProcessing}
            className="transcribe-btn"
            style={{ marginLeft: '10px', backgroundColor: '#10b981' }}
          >
            🎵 Test with Sample Audio
          </button>
        </div>

        {isLoading && (
          <div className="status">
            <div className="loader"></div>
            <p>Loading models... {progress?.text || ''}</p>
            {progress?.progress && (
              <div className="progress-bar">
                <div 
                  className="progress-fill" 
                  style={{ width: `${progress.progress}%` }}
                ></div>
              </div>
            )}
          </div>
        )}

        {isProcessing && !isLoading && (
          <div className="status">
            <div className="loader"></div>
            <p>Transcribing audio...</p>
            {progress?.text && <p className="progress-text">{progress.text}</p>}
          </div>
        )}

        {error && (
          <div className="error">
            <strong>Error:</strong> {error}
          </div>
        )}

        {transcription.length > 0 && (
          <div className="results">
            <h2>Transcription Results</h2>
            <div className="transcription-list">
              {transcription.map((item, index) => (
                <div key={index} className="transcription-item">
                  <div className="speaker-info">
                    <span 
                      className="speaker-badge"
                      style={{ backgroundColor: getSpeakerColor(item.speaker) }}
                    >
                      {item.speaker}
                    </span>
                    <span className="timestamp">
                      {formatTime(item.start)} - {formatTime(item.end)}
                    </span>
                  </div>
                  <p className="text">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

export default App
