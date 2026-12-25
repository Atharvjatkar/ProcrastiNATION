import { useCallback, useRef, useState } from 'react';
import { api } from '../api/client.js';

export function useVoiceAgent({ onTranscript, onError }) {
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micDenied, setMicDenied] = useState(false);

  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const audioRef = useRef(null);
  const customStopHandlerRef = useRef(null);

  const cleanupStream = () => {
    clearInterval(timerRef.current);
    timerRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecording(false);
  }, []);

  const startRecording = useCallback(
    async (languageCode = 'unknown', mode = 'transcribe', onAudioCaptured = null) => {
      if (isRecording || isTranscribing) return;
      if (!navigator.mediaDevices?.getUserMedia) {
        onError?.('Microphone recording is not supported in this browser. Use the text command fallback.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        setMicDenied(false);
        streamRef.current = stream;
        customStopHandlerRef.current = typeof onAudioCaptured === 'function' ? onAudioCaptured : null;

        const mimeCandidates = [
          'audio/webm;codecs=opus',
          'audio/webm',
          'audio/ogg;codecs=opus',
          'audio/mp4'
        ];
        const mimeType =
          mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

        const recorder = new MediaRecorder(
          stream,
          mimeType ? { mimeType } : undefined
        );
        recorderRef.current = recorder;
        chunksRef.current = [];
        setRecordingSeconds(0);
        setIsRecording(true);

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
        };

        recorder.onstop = async () => {
          cleanupStream();
          const finalMime = recorder.mimeType || mimeType || 'audio/webm';
          const blob = new Blob(chunksRef.current, { type: finalMime });
          const ext = finalMime.includes('mp4')
            ? 'm4a'
            : finalMime.includes('ogg')
            ? 'ogg'
            : 'webm';

          if (customStopHandlerRef.current) {
            const handler = customStopHandlerRef.current;
            customStopHandlerRef.current = null;
            if (blob.size < 350) {
              await handler(null, `voice.${ext}`, 'Silence / clip too short. Hold Push-to-Talk while speaking or type your command.');
              return;
            }
            await handler(blob, `voice.${ext}`, null);
            return;
          }

          if (blob.size < 350) {
            onError?.('Recording was too short or silent. Hold and speak clearly, or use text fallback.');
            return;
          }

          setIsTranscribing(true);
          try {
            const res = await api.transcribeAudio(
              blob,
              `voice.${ext}`,
              languageCode,
              mode
            );
            if (res.transcript?.trim()) {
              onTranscript?.(res.transcript.trim(), res);
            } else {
              onError?.('No speech detected in recording.');
            }
          } catch (err) {
            onError?.(err.message || 'Voice transcription failed');
          } finally {
            setIsTranscribing(false);
          }
        };

        recorder.start(250);
        timerRef.current = setInterval(() => {
          setRecordingSeconds((sec) => {
            if (sec >= 27) {
              // Saaras REST endpoint caps clips at 30s
              stopRecording();
              return 28;
            }
            return sec + 1;
          });
        }, 1000);
      } catch (err) {
        cleanupStream();
        setIsRecording(false);
        const denied =
          err?.name === 'NotAllowedError' ||
          err?.name === 'PermissionDeniedError' ||
          /denied|permission/i.test(err?.message || '');
        if (denied) {
          setMicDenied(true);
          onError?.('Microphone permission denied. Allow mic access in your browser or use the text command fallback.');
        } else {
          onError?.(err.message || 'Could not access microphone. Use the text command fallback.');
        }
      }
    },
    [isRecording, isTranscribing, onError, onTranscript, stopRecording]
  );

  const stopSpeaking = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setIsSpeaking(false);
  }, []);

  const playBase64Audio = useCallback(
    (audioBase64, mimeType = 'audio/wav') => {
      stopSpeaking();
      const audio = new Audio(`data:${mimeType};base64,${audioBase64}`);
      audioRef.current = audio;
      setIsSpeaking(true);
      audio.onended = () => setIsSpeaking(false);
      audio.onerror = () => {
        setIsSpeaking(false);
        onError?.('Could not play synthesized audio.');
      };
      audio.play().catch((err) => {
        setIsSpeaking(false);
        onError?.(err.message || 'Audio playback blocked by browser.');
      });
    },
    [onError, stopSpeaking]
  );

  const speakText = useCallback(
    async (text, languageCode = 'auto', speaker = 'shubh') => {
      if (!text?.trim()) return;
      try {
        const res = await api.speakText(text, languageCode, speaker);
        playBase64Audio(res.audioBase64, res.mimeType || 'audio/wav');
      } catch (err) {
        onError?.(err.message || 'Sarvam Bulbul TTS failed');
      }
    },
    [onError, playBase64Audio]
  );

  const speakDailyBrief = useCallback(
    async (languageCode = 'en-IN') => {
      try {
        const res = await fetch('/api/voice/daily-brief', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language_code: languageCode })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Daily brief TTS failed');
        playBase64Audio(data.audioBase64, data.mimeType || 'audio/wav');
        return data.summary;
      } catch (err) {
        onError?.(err.message || 'Daily brief TTS failed');
        return null;
      }
    },
    [onError, playBase64Audio]
  );

  const triggerVoiceNudge = useCallback(
    async ({
      language = 'english',
      task_id = null,
      reason = 'manual',
      speaker = 'shubh'
    } = {}) => {
      try {
        const data = await api.voiceNudge({ language, task_id, reason, speaker });
        playBase64Audio(data.audioBase64, data.mimeType || 'audio/wav');
        return data;
      } catch (err) {
        onError?.(err.message || 'Voice nudge failed');
        return null;
      }
    },
    [onError, playBase64Audio]
  );

  return {
    isRecording,
    isTranscribing,
    isSpeaking,
    recordingSeconds,
    micDenied,
    clearMicDenied: () => setMicDenied(false),
    startRecording,
    stopRecording,
    stopSpeaking,
    playBase64Audio,
    speakText,
    speakDailyBrief,
    triggerVoiceNudge
  };
}
