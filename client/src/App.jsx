import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api/client.js';
import { useVoiceAgent } from './hooks/useVoiceAgent.js';
import { Navigation } from './components/Navigation.jsx';
import { AuthGate } from './components/AuthGate.jsx';
import { HorizonCanvas } from './components/HorizonCanvas.jsx';
import { TaskHorizonScreen } from './components/TaskHorizonScreen.jsx';
import { AgentView } from './views/AgentView.jsx';
import { TasksView } from './views/TasksView.jsx';
import { FocusView } from './views/FocusView.jsx';
import { ActivityView } from './views/ActivityView.jsx';
import { SettingsView } from './views/SettingsView.jsx';

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState(null);
  const [health, setHealth] = useState({ sarvamConfigured: false });

  const [tasks, setTasks] = useState([]);
  const [focusTask, setFocusTask] = useState(null);
  const [focusMinutesToday, setFocusMinutesToday] = useState(0);
  const [messages, setMessages] = useState([]);
  const [activePlan, setActivePlan] = useState(null);
  const [artifacts, setArtifacts] = useState([]);
  const [toolCalls, setToolCalls] = useState([]);
  const [calibration, setCalibration] = useState(null);
  const [activities, setActivities] = useState([]);
  const [memories, setMemories] = useState([]);
  const [isPlanning, setIsPlanning] = useState(false);
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [isRunningVoiceCommand, setIsRunningVoiceCommand] = useState(false);
  const [voiceCommandResult, setVoiceCommandResult] = useState(null);
  const [startingTaskId, setStartingTaskId] = useState(null);
  const [launchPack, setLaunchPack] = useState(null);
  const [voiceLanguage, setVoiceLanguage] = useState('unknown');
  const [voiceMode, setVoiceMode] = useState('transcribe');
  const [voiceSpeaker, setVoiceSpeaker] = useState('shubh');
  const [selectedModel, setSelectedModel] = useState('sarvam-105b');
  const [nudgeLanguage, setNudgeLanguage] = useState('hinglish');
  const [nudgeIntervalMin, setNudgeIntervalMin] = useState(0);
  const [loadingData, setLoadingData] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, tone = 'info') => {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 3200);
  }, []);

  const loadWorkspace = useCallback(async () => {
    setLoadingData(true);
    try {
      const [tasksRes, focusRes, activityRes, memoryRes, agentRes, calRes] =
        await Promise.all([
          api.getTasks(),
          api.getFocus(),
          api.getActivity(),
          api.getMemories(),
          api.getAgentState(),
          api.getCalibration()
        ]);
      setTasks(tasksRes.tasks || []);
      setFocusMinutesToday(focusRes.focusMinutesToday || 0);
      setActivities(activityRes.activities || []);
      setMemories(memoryRes.memories || []);
      setMessages(agentRes.messages || []);
      setActivePlan(agentRes.activePlan || null);
      setArtifacts(agentRes.artifacts || []);
      setToolCalls(agentRes.toolCalls || []);
      setCalibration(calRes.calibration || null);
    } catch (err) {
      showToast(err.message || 'Failed to sync workspace', 'error');
    } finally {
      setLoadingData(false);
    }
  }, [showToast]);

  useEffect(() => {
    Promise.all([
      api.health().catch(() => null),
      api.me().catch(() => null)
    ]).then(([healthData, meData]) => {
      if (healthData) setHealth(healthData);
      if (meData?.user) {
        setUser(meData.user);
        loadWorkspace();
      }
      setAuthChecking(false);
    });
  }, [loadWorkspace]);

  const handleAuthSuccess = async (mode, payload) => {
    const res =
      mode === 'register'
        ? await api.register(payload)
        : await api.login(payload);
    setUser(res.user);
    setActiveTab('home');
    await loadWorkspace();
    showToast(`Welcome back, ${res.user.display_name}!`);
  };

  const handleGuestStart = async () => {
    const res = await api.guestSession();
    setUser(res.user);
    setActiveTab('home');
    await loadWorkspace();
    showToast('Workspace ready. Stop scrolling, start doing.');
  };

  const ensureGuestSession = useCallback(async () => {
    if (user) return user;
    const res = await api.guestSession();
    setUser(res.user);
    await loadWorkspace();
    return res.user;
  }, [user, loadWorkspace]);

  const handleLogout = async () => {
    await api.logout();
    setUser(null);
    setActiveTab('home');
    setTasks([]);
    setActivities([]);
    setMemories([]);
    setMessages([]);
    setActivePlan(null);
    setArtifacts([]);
  };

  const handleToggleTask = async (task) => {
    const nextStatus = task.status === 'done' ? 'todo' : 'done';
    const res = await api.updateTask(task.id, { status: nextStatus });
    setTasks((prev) => prev.map((t) => (t.id === task.id ? res.task : t)));
    const actRes = await api.getActivity();
    setActivities(actRes.activities || []);
    if (nextStatus === 'done') showToast('Task shipped! +1 Momentum');
  };

  const handleToggleSubtask = async (taskId, sub) => {
    const nextDone = !sub.is_done;
    const res = await api.toggleSubtask(taskId, sub.id, nextDone);
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              subtasks: t.subtasks.map((s) =>
                s.id === sub.id ? res.subtask : s
              )
            }
          : t
      )
    );
  };

  const handleCreateTask = async (payload) => {
    const res = await api.createTask(payload);
    setTasks((prev) => [res.task, ...prev]);
    const actRes = await api.getActivity();
    setActivities(actRes.activities || []);
    showToast('Task saved to SQLite.');
  };

  const handleUpdateTask = async (taskId, payload) => {
    const res = await api.updateTask(taskId, payload);
    setTasks((prev) => prev.map((t) => (t.id === taskId ? res.task : t)));
    if (focusTask?.id === taskId) {
      setFocusTask(res.task);
    }
    const [actRes, calRes] = await Promise.all([
      api.getActivity(),
      api.getCalibration()
    ]);
    setActivities(actRes.activities || []);
    setCalibration(calRes.calibration || null);
    showToast('Task updated.');
  };

  const handleCreateSubtask = async (taskId, title, estimatedMinutes = 15) => {
    const res = await api.createSubtask(taskId, {
      title,
      estimated_minutes: estimatedMinutes
    });
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? { ...t, subtasks: [...(t.subtasks || []), res.subtask] }
          : t
      )
    );
    showToast('Subtask added.');
  };

  const handleDeleteTask = async (id) => {
    await api.deleteTask(id);
    setTasks((prev) => prev.filter((t) => t.id !== id));
    const actRes = await api.getActivity();
    setActivities(actRes.activities || []);
    showToast('Task deleted.');
  };

  const handleSnoozeTask = async (task) => {
    try {
      const res = await api.snoozeTask(task.id, 60);
      setTasks((prev) => prev.map((t) => (t.id === task.id ? res.task : t)));
      const [actRes, calRes] = await Promise.all([
        api.getActivity(),
        api.getCalibration()
      ]);
      setActivities(actRes.activities || []);
      setCalibration(calRes.calibration || null);
      showToast(`Snoozed "${task.title}" +1h (logged for calibration).`);
    } catch (err) {
      showToast(err.message || 'Could not snooze task', 'error');
    }
  };

  const handleCompleteFocus = async ({ task_id, duration_minutes, notes }) => {
    await api.logFocus({ task_id, duration_minutes, notes });
    const [focusRes, actRes, tasksRes, calRes] = await Promise.all([
      api.getFocus(),
      api.getActivity(),
      api.getTasks(),
      api.getCalibration()
    ]);
    setFocusMinutesToday(focusRes.focusMinutesToday || 0);
    setActivities(actRes.activities || []);
    setTasks(tasksRes.tasks || []);
    setCalibration(calRes.calibration || null);
    showToast(`Locked in ${duration_minutes}m focus sprint!`);
  };

  const handleDeleteMemory = async (id) => {
    await api.deleteMemory(id);
    setMemories((prev) => prev.filter((m) => m.id !== id));
    showToast('Memory deleted.');
  };

  const handleClearMemories = async () => {
    await api.clearMemories();
    setMemories([]);
    const actRes = await api.getActivity();
    setActivities(actRes.activities || []);
    showToast('AI memory vault cleared.');
  };

  const handleResetDemoData = async () => {
    try {
      await api.resetDemoData();
      setTasks([]);
      setFocusTask(null);
      setFocusMinutesToday(0);
      setMessages([]);
      setActivePlan(null);
      setArtifacts([]);
      setToolCalls([]);
      setMemories([]);
      setLaunchPack(null);
      setVoiceCommandResult(null);
      await loadWorkspace();
      setActiveTab('home');
      showToast('Demo workspace reset cleanly.');
    } catch (err) {
      showToast(err.message || 'Could not reset demo data', 'error');
    }
  };

  const handleSendToAgent = async (promptText) => {
    setActiveTab('agent');
    const optimisticId = `temp-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: optimisticId, role: 'user', content: promptText }
    ]);
    setIsPlanning(true);
    try {
      const res = await api.planWithAgent(
        promptText,
        activePlan?.id || null,
        selectedModel
      );
      setMessages(res.messages || []);
      setActivePlan(res.plan || null);
      const actRes = await api.getActivity();
      setActivities(actRes.activities || []);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `Could not reach Sarvam 105B planner: ${err.message}`
        }
      ]);
      showToast(err.message || 'Agent planning failed', 'error');
    } finally {
      setIsPlanning(false);
    }
  };

  const voice = useVoiceAgent({
    onTranscript: (transcript) => {
      showToast('Voice transcribed via Sarvam Saaras!');
      handleSendToAgent(transcript);
    },
    onError: (msg) => showToast(msg, 'error')
  });

  const handleSpeakDailyBrief = async () => {
    const summary = await voice.speakDailyBrief(
      voiceLanguage === 'unknown' ? 'en-IN' : voiceLanguage
    );
    if (summary) {
      showToast('Playing daily brief via Sarvam Bulbul!');
    }
  };

  const handleTriggerNudge = useCallback(
    async (reason = 'manual') => {
      const res = await voice.triggerVoiceNudge({
        language: nudgeLanguage,
        task_id: focusTask?.id || null,
        reason,
        speaker: voiceSpeaker
      });
      if (res?.text) {
        showToast(`Nudge (${res.language}): ${res.text}`);
      }
    },
    [focusTask?.id, nudgeLanguage, showToast, voice, voiceSpeaker]
  );

  useEffect(() => {
    if (!user || !health.sarvamConfigured || !nudgeIntervalMin) return;
    const hasPending = tasks.some((t) => t.status !== 'done');
    if (!hasPending) return;

    const id = setInterval(() => {
      if (document.visibilityState === 'visible') {
        handleTriggerNudge('idle');
      }
    }, nudgeIntervalMin * 60000);
    return () => clearInterval(id);
  }, [user, health.sarvamConfigured, nudgeIntervalMin, tasks, handleTriggerNudge]);

  const handleUploadPdf = async (file) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      showToast('Please select a PDF file (.pdf).', 'error');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast('PDF must be 15 MB or smaller.', 'error');
      return;
    }

    setActiveTab('agent');
    setIsUploadingPdf(true);
    try {
      const lang =
        voiceLanguage === 'hi-IN' || voiceLanguage === 'mr-IN'
          ? voiceLanguage
          : 'en-IN';
      const res = await api.extractDocument(file, lang);
      if (res.plan) setActivePlan(res.plan);
      if (res.messages) setMessages(res.messages);
      const actRes = await api.getActivity();
      setActivities(actRes.activities || []);
      if (res.duplicate) {
        showToast(res.message || 'Already queued for review.');
      } else {
        showToast(`Extracted tasks from "${file.name}". Review & approve!`);
      }
    } catch (err) {
      showToast(err.message || 'Could not extract tasks from PDF', 'error');
    } finally {
      setIsUploadingPdf(false);
    }
  };

  const handleRejectPlan = async (planId) => {
    try {
      const res = await api.rejectPlan(planId);
      setActivePlan(null);
      if (res.messages) setMessages(res.messages);
      showToast('Plan dismissed.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const applyVoiceCommandResponse = useCallback(
    async (res) => {
      setVoiceCommandResult(res);
      if (res?.plan) setActivePlan(res.plan);
      if (res?.messages) setMessages(res.messages);
      if (res?.audioBase64) {
        voice.playBase64Audio(res.audioBase64, res.mimeType || 'audio/wav');
      }
      if (res?.status === 'silence') {
        showToast(res.spoken_reply || 'No speech detected.', 'error');
      } else if (res?.tts_warning) {
        showToast(res.tts_warning, 'error');
      }
      const actRes = await api.getActivity().catch(() => null);
      if (actRes?.activities) setActivities(actRes.activities);
    },
    [showToast, voice]
  );

  const handleStartVoiceCommandRecording = (contextTaskId = null) => {
    voice.startRecording(
      voiceLanguage,
      voiceMode,
      async (blob, filename, shortError) => {
        if (shortError || !blob) {
          setVoiceCommandResult({
            status: 'silence',
            input_mode: 'audio',
            transcript: '',
            spoken_reply:
              shortError ||
              'No speech detected — hold Push-to-Talk longer or use the text command fallback.'
          });
          showToast(shortError || 'No speech detected.', 'error');
          return;
        }
        setIsRunningVoiceCommand(true);
        try {
          const res = await api.voiceCommandAudio(blob, filename, {
            languageCode: voiceLanguage,
            mode: voiceMode,
            contextTaskId,
            speaker: voiceSpeaker
          });
          await applyVoiceCommandResponse(res);
        } catch (err) {
          const msg = err.message || 'Voice command failed';
          setVoiceCommandResult({ status: 'error', error: msg });
          showToast(msg, 'error');
        } finally {
          setIsRunningVoiceCommand(false);
        }
      }
    );
  };

  const handleRunVoiceCommandText = async (
    textCommand,
    { contextTaskId = null, clarifyTaskId = null, languageCode = null } = {}
  ) => {
    if (!textCommand?.trim()) return;
    setIsRunningVoiceCommand(true);
    try {
      const res = await api.voiceCommandText({
        textCommand: textCommand.trim(),
        languageCode: languageCode || voiceLanguage,
        contextTaskId,
        clarifyTaskId,
        speaker: voiceSpeaker
      });
      await applyVoiceCommandResponse(res);
    } catch (err) {
      const msg = err.message || 'Voice command failed';
      setVoiceCommandResult({
        status: 'error',
        transcript: textCommand.trim(),
        error: msg
      });
      showToast(msg, 'error');
    } finally {
      setIsRunningVoiceCommand(false);
    }
  };

  const handleApprovePlan = async (planId, selectedActionIndices, editedPlan = null) => {
    setIsExecuting(true);
    try {
      const res = await api.approvePlan(planId, selectedActionIndices, editedPlan);
      setActivePlan(null);
      setVoiceCommandResult((prev) =>
        prev?.plan?.id === planId ? { ...prev, status: 'confirmed_executed' } : prev
      );
      setTasks(res.tasks || []);
      setArtifacts(res.artifacts || []);
      setMessages(res.messages || []);
      setToolCalls(res.toolCalls || []);
      const focusCmd = (res.results || []).find((r) => r.ok && r.focusLaunch);
      if (focusCmd) {
        const matchedTask = (res.tasks || []).find(
          (t) => t.id === focusCmd.focusLaunch.taskId
        );
        if (matchedTask) setFocusTask(matchedTask);
        setActiveTab('focus');
      }
      const [actRes, memRes] = await Promise.all([
        api.getActivity(),
        api.getMemories()
      ]);
      setActivities(actRes.activities || []);
      setMemories(memRes.memories || []);
      showToast('Plan executed! Check My Tasks & Generated Outputs.');
    } catch (err) {
      showToast(err.message || 'Execution failed', 'error');
    } finally {
      setIsExecuting(false);
    }
  };

  const handleApproveArtifactEmail = async (artifactId) => {
    try {
      const res = await api.updateArtifactStatus(artifactId, 'approved');
      setArtifacts((prev) =>
        prev.map((a) => (a.id === artifactId ? res.artifact : a))
      );
      const actRes = await api.getActivity();
      setActivities(actRes.activities || []);
      showToast('Email draft approved & ready to send!');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleTranslateArtifact = async (artifactId, targetLanguageCode) => {
    try {
      const res = await api.translateArtifact(artifactId, targetLanguageCode);
      if (res.artifact) {
        setArtifacts((prev) => [res.artifact, ...prev]);
      }
      const actRes = await api.getActivity();
      setActivities(actRes.activities || []);
      showToast(`Translated output to ${targetLanguageCode} via Sarvam Mayura!`);
      return res.artifact;
    } catch (err) {
      showToast(err.message || 'Translation failed', 'error');
      return null;
    }
  };

  const handleStartSomethingNew = async (title) => {
    const created = await api.createTask({
      title,
      priority: 'high',
      category: 'study',
      estimated_minutes: 25
    });
    const newTask = created.task;
    let launchTask = newTask;
    let firstMove = `Spend 2 minutes opening "${title}" and writing the first piece.`;
    try {
      const startRes = await api.startForMe(newTask.id);
      setTasks(startRes.tasks || [newTask]);
      setToolCalls(startRes.toolCalls || []);
      if (startRes.artifact) {
        setArtifacts((prev) => [
          startRes.artifact,
          ...prev.filter((a) => a.id !== startRes.artifact.id)
        ]);
      }
      launchTask =
        (startRes.tasks || []).find((t) => t.id === newTask.id) || newTask;
      firstMove = startRes.two_minute_action || firstMove;
      setLaunchPack({
        task: launchTask,
        two_minute_action: firstMove,
        artifact: startRes.artifact
      });
    } catch {
      setTasks((prev) => [newTask, ...prev]);
    }
    const actRes = await api.getActivity().catch(() => null);
    if (actRes?.activities) setActivities(actRes.activities);
    setFocusTask(launchTask);
    setActiveTab('focus');
    showToast(`2-Min First Step: ${firstMove}`);
  };

  const handlePlanWithDeadline = async ({
    title,
    deadlineContext
  }) => {
    const prompt = deadlineContext ? `${title} (due: ${deadlineContext})` : title;
    await handleSendToAgent(prompt);
  };

  const handleOpenRescueWithMinutes = async (titleOrNull, minutesLeft) => {
    if (titleOrNull) {
      const dueAt =
        minutesLeft !== null && Number.isFinite(minutesLeft)
          ? new Date(Date.now() + minutesLeft * 60000).toISOString()
          : null;
      const created = await api.createTask({
        title: titleOrNull,
        priority: 'critical',
        due_at: dueAt,
        estimated_minutes: 60
      });
      setTasks((prev) => [created.task, ...prev]);
      setFocusTask(created.task);
    }
    setActiveTab('focus');
  };

  const handleStartForMe = async (task) => {
    setStartingTaskId(task.id);
    try {
      const res = await api.startForMe(task.id);
      setTasks(res.tasks || []);
      setToolCalls(res.toolCalls || []);
      if (res.artifact) {
        setArtifacts((prev) => [
          res.artifact,
          ...prev.filter((a) => a.id !== res.artifact.id)
        ]);
      }
      setLaunchPack({
        task,
        two_minute_action: res.two_minute_action,
        artifact: res.artifact
      });
      const actRes = await api.getActivity();
      setActivities(actRes.activities || []);
      showToast(`2-Min First Step: ${res.two_minute_action}`);
    } catch (err) {
      showToast(err.message || 'Could not generate starter draft', 'error');
    } finally {
      setStartingTaskId(null);
    }
  };

  const pendingCount = tasks.filter((t) => t.status !== 'done').length;

  const nearestTimedTask = useMemo(() => {
    const timed = tasks
      .filter((t) => t.status !== 'done' && t.due_at)
      .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime());
    return timed[0] || null;
  }, [tasks]);

  const nearestMinutesLeft = useMemo(() => {
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('previewMinutes');
      if (q !== null && q !== '' && q !== 'morning' && Number.isFinite(Number(q))) {
        return Number(q);
      }
    }
    if (!nearestTimedTask?.due_at) return null;
    return Math.round((new Date(nearestTimedTask.due_at).getTime() - Date.now()) / 60000);
  }, [nearestTimedTask]);

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#0B0A09] flex items-center justify-center text-sm font-sans text-[#B6ACA0]">
        Loading ProcrastiNATION...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        onAuthSuccess={handleAuthSuccess}
        onGuestStart={handleGuestStart}
      />
    );
  }

  if (activeTab === 'home') {
    return (
      <TaskHorizonScreen
        user={user}
        tasks={tasks}
        focusMinutesToday={focusMinutesToday}
        onLogout={handleLogout}
        onEnsureGuest={ensureGuestSession}
        onNavigate={(tab) => setActiveTab(tab)}
        onStartSomethingNew={handleStartSomethingNew}
        onPlanWithDeadline={handlePlanWithDeadline}
        onOpenRescueWithMinutes={handleOpenRescueWithMinutes}
        onUploadPdf={handleUploadPdf}
        onStartForMe={handleStartForMe}
        onOpenFocus={(t) => {
          setFocusTask(t || null);
          setActiveTab('focus');
        }}
        onSpeakDailyBrief={handleSpeakDailyBrief}
        isSpeaking={voice.isSpeaking}
        isUploadingPdf={isUploadingPdf}
        startingTaskId={startingTaskId}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0A09] text-[#F5EFE6]">
      <Navigation
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        pendingCount={pendingCount}
        user={user}
        onLogout={handleLogout}
      />

      <main className="lg:pl-60 pb-20 lg:pb-10">
        {/* Thin connected sky/sea horizon strip across interior screens */}
        <div className="relative h-14 sm:h-16 w-full overflow-hidden border-b border-[#F5EFE6]/12 bg-[#0B0A09]">
          <HorizonCanvas minutesLeft={nearestMinutesLeft} compact />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B0A09]/85 via-[#0B0A09]/40 to-transparent"
          />
          <div className="relative z-10 max-w-6xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center">
            <p className="font-mono text-[11px] text-[#DFD7CA] truncate max-w-[70%]">
              {nearestTimedTask
                ? `Nearest deadline: ${nearestTimedTask.title}`
                : 'No urgent deadline queued'}
            </p>
          </div>
        </div>

        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {loadingData && tasks.length === 0 ? (
            <div className="pn-surface p-8 text-center font-mono text-xs text-[#877D71]">
              Syncing your workspace...
            </div>
          ) : (
            <>
              {activeTab === 'agent' && (
                <AgentView
                  tasks={tasks}
                  messages={messages}
                  activePlan={activePlan}
                  artifacts={artifacts}
                  isPlanning={isPlanning}
                  isUploadingPdf={isUploadingPdf}
                  isExecuting={isExecuting}
                  isRecording={voice.isRecording}
                  isSpeaking={voice.isSpeaking}
                  recordingSeconds={voice.recordingSeconds}
                  micDenied={voice.micDenied}
                  isRunningVoiceCommand={isRunningVoiceCommand}
                  voiceCommandResult={voiceCommandResult}
                  sarvamConfigured={health.sarvamConfigured}
                  onSendPrompt={handleSendToAgent}
                  onUploadPdf={handleUploadPdf}
                  onApprovePlan={handleApprovePlan}
                  onRejectPlan={handleRejectPlan}
                  onApproveArtifactEmail={handleApproveArtifactEmail}
                  onTranslateArtifact={handleTranslateArtifact}
                  onStopRecording={voice.stopRecording}
                  onStartVoiceCommandRecording={handleStartVoiceCommandRecording}
                  onRunVoiceCommandText={handleRunVoiceCommandText}
                  onClearVoiceCommand={() => setVoiceCommandResult(null)}
                  onReplayVoiceAudio={(b64, mime) =>
                    voice.playBase64Audio(b64, mime)
                  }
                  onSpeakText={(text) =>
                    voice.speakText(
                      text,
                      voiceLanguage === 'unknown' ? 'auto' : voiceLanguage,
                      voiceSpeaker
                    )
                  }
                  onStopSpeaking={voice.stopSpeaking}
                  onSpeakDailyBrief={handleSpeakDailyBrief}
                />
              )}

              {activeTab === 'tasks' && (
                <TasksView
                  tasks={tasks}
                  onCreateTask={handleCreateTask}
                  onUpdateTask={handleUpdateTask}
                  onCreateSubtask={handleCreateSubtask}
                  onToggleTask={handleToggleTask}
                  onToggleSubtask={handleToggleSubtask}
                  onDeleteTask={handleDeleteTask}
                  onSnoozeTask={handleSnoozeTask}
                  onOpenFocus={(t) => {
                    setFocusTask(t);
                    setActiveTab('focus');
                  }}
                  onStartForMe={handleStartForMe}
                  startingTaskId={startingTaskId}
                  onAskAgentForTask={(task) =>
                    handleSendToAgent(
                      `Break down "${task.title}" into micro-subtasks and generate helpful prep materials.`
                    )
                  }
                />
              )}

              {activeTab === 'focus' && (
                <FocusView
                  tasks={tasks}
                  selectedTask={focusTask}
                  launchPack={launchPack}
                  onSelectTask={setFocusTask}
                  onToggleSubtask={handleToggleSubtask}
                  onCompleteFocusSession={handleCompleteFocus}
                  onApproveRescuePlan={(planId) => handleApprovePlan(planId)}
                  onNotify={showToast}
                />
              )}

              {activeTab === 'activity' && (
                <ActivityView
                  activities={activities}
                  toolCalls={toolCalls}
                  calibration={calibration}
                  memories={memories}
                  onDeleteMemory={handleDeleteMemory}
                  onClearMemories={handleClearMemories}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  selectedModel={selectedModel}
                  onSelectedModelChange={setSelectedModel}
                  availableChatModels={health.availableChatModels || []}
                  voiceLanguage={voiceLanguage}
                  onVoiceLanguageChange={setVoiceLanguage}
                  voiceMode={voiceMode}
                  onVoiceModeChange={setVoiceMode}
                  voiceSpeaker={voiceSpeaker}
                  onVoiceSpeakerChange={setVoiceSpeaker}
                  availableSpeakers={health.availableSpeakers || []}
                  nudgeLanguage={nudgeLanguage}
                  onNudgeLanguageChange={setNudgeLanguage}
                  nudgeIntervalMin={nudgeIntervalMin}
                  onNudgeIntervalChange={setNudgeIntervalMin}
                  onTriggerNudge={() => handleTriggerNudge('manual')}
                  isSpeaking={voice.isSpeaking}
                  sarvamConfigured={health.sarvamConfigured}
                  onResetDemoData={handleResetDemoData}
                />
              )}
            </>
          )}
        </div>
      </main>

      {launchPack && activeTab !== 'focus' && (
        <div className="fixed inset-0 z-50 bg-[#0B0A09]/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl pn-surface border-[#D9822B]/55 p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#D9822B]">
                  START FOR ME • LAUNCHPAD
                </span>
                <h3 className="font-sans text-lg font-semibold text-[#F5EFE6] mt-0.5">
                  {launchPack.task.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLaunchPack(null)}
                className="pn-btn-secondary px-2.5 py-1 text-xs"
              >
                Close
              </button>
            </div>

            <div className="pn-panel border-l-2 border-[#D9822B] p-3.5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-[#D9822B] font-bold">
                Your 2-Minute First Step
              </p>
              <p className="mt-1 text-sm font-medium text-[#F5EFE6]">
                {launchPack.two_minute_action}
              </p>
            </div>

            <div className="space-y-1.5">
              <p className="font-mono text-[10px] uppercase text-[#877D71]">
                {launchPack.artifact?.title || 'Starter Draft'}
              </p>
              <div className="max-h-60 overflow-y-auto pn-input p-3.5 text-xs text-[#DFD7CA] whitespace-pre-wrap leading-relaxed">
                {launchPack.artifact?.content_markdown}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(
                    launchPack.artifact?.content_markdown || ''
                  );
                  showToast('Starter draft copied.');
                }}
                className="pn-btn-secondary px-3.5 py-2 text-xs"
              >
                Copy Draft
              </button>
              <button
                type="button"
                onClick={() => {
                  setFocusTask(launchPack.task);
                  setLaunchPack(null);
                  setActiveTab('focus');
                }}
                className="pn-btn-primary text-xs px-4 py-2"
              >
                Open Focus Timer
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`fixed bottom-20 lg:bottom-6 right-5 z-50 rounded-sm bg-[#1A1714] px-4 py-2.5 text-xs font-medium text-[#F5EFE6] border ${
            toast.tone === 'error'
              ? 'border-[#E8846B]/60'
              : 'border-[#D9822B]/55'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
