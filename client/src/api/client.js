async function request(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = isFormData
    ? { ...(options.headers || {}) }
    : { 'Content-Type': 'application/json', ...(options.headers || {}) };

  const res = await fetch(path, {
    credentials: 'include',
    ...options,
    headers
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const api = {
  health: () => request('/api/health'),

  // Auth
  me: () => request('/api/auth/me'),
  login: (body) =>
    request('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  register: (body) =>
    request('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  guestSession: () => request('/api/auth/guest', { method: 'POST' }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),

  // Tasks & Subtasks
  getTasks: () => request('/api/tasks'),
  createTask: (body) =>
    request('/api/tasks', { method: 'POST', body: JSON.stringify(body) }),
  updateTask: (id, body) =>
    request(`/api/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteTask: (id) => request(`/api/tasks/${id}`, { method: 'DELETE' }),
  snoozeTask: (id, minutes = 60) =>
    request(`/api/tasks/${id}/snooze`, {
      method: 'POST',
      body: JSON.stringify({ minutes })
    }),
  createSubtask: (taskId, body) =>
    request(`/api/tasks/${taskId}/subtasks`, {
      method: 'POST',
      body: JSON.stringify(body)
    }),
  toggleSubtask: (taskId, subId, is_done) =>
    request(`/api/tasks/${taskId}/subtasks/${subId}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_done })
    }),

  // Productivity & Memory
  getFocus: () => request('/api/focus'),
  logFocus: (body) =>
    request('/api/focus', { method: 'POST', body: JSON.stringify(body) }),
  getActivity: () => request('/api/activity'),
  getDailySummary: () => request('/api/summary/daily'),
  getCalibration: () => request('/api/calibration'),
  getMemories: () => request('/api/memory'),
  addMemory: (body) =>
    request('/api/memory', { method: 'POST', body: JSON.stringify(body) }),
  deleteMemory: (id) => request(`/api/memory/${id}`, { method: 'DELETE' }),
  clearMemories: () => request('/api/memory', { method: 'DELETE' }),

  // Agent & Artifacts (Phase 3 & 5)
  getAgentState: () => request('/api/agent/state'),
  planWithAgent: (prompt, planId = null, model = null) =>
    request('/api/agent/plan', {
      method: 'POST',
      body: JSON.stringify({ prompt, planId, ...(model ? { model } : {}) })
    }),
  updatePlan: (planId, editedPlan) =>
    request(`/api/agent/plans/${planId}`, {
      method: 'PATCH',
      body: JSON.stringify(editedPlan)
    }),
  approvePlan: (planId, selectedActionIndices = null, editedPlan = null) =>
    request(`/api/agent/plans/${planId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ selectedActionIndices, editedPlan })
    }),
  rejectPlan: (planId) =>
    request(`/api/agent/plans/${planId}/reject`, { method: 'POST' }),
  updateArtifactStatus: (artifactId, status) =>
    request(`/api/agent/artifacts/${artifactId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    }),
  translateArtifact: (artifactId, target_language_code) =>
    request(`/api/agent/artifacts/${artifactId}/translate`, {
      method: 'POST',
      body: JSON.stringify({ target_language_code })
    }),
  extractDocument: (file, language = 'en-IN') => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('language', language);
    return request('/api/agent/documents/extract', {
      method: 'POST',
      body: formData
    });
  },
  startForMe: (taskId) =>
    request(`/api/agent/tasks/${taskId}/start-for-me`, {
      method: 'POST',
      body: JSON.stringify({})
    }),
  stuckHelp: (body) =>
    request('/api/agent/stuck', {
      method: 'POST',
      body: JSON.stringify(body)
    }),
  deadlineRescue: (body) =>
    request('/api/agent/deadline-rescue', {
      method: 'POST',
      body: JSON.stringify(body)
    }),

  // Voice (Phase 4)
  transcribeAudio: (
    blob,
    filename = 'voice.webm',
    languageCode = 'unknown',
    mode = 'transcribe'
  ) => {
    const formData = new FormData();
    formData.append('audio', blob, filename);
    formData.append('language_code', languageCode);
    formData.append('mode', mode);
    return request('/api/voice/transcribe', {
      method: 'POST',
      body: formData
    });
  },
  speakText: (text, languageCode = 'auto', speaker = 'shubh', pace = 1.0) =>
    request('/api/voice/speak', {
      method: 'POST',
      body: JSON.stringify({ text, language_code: languageCode, speaker, pace })
    }),
  voiceNudge: ({
    language = 'english',
    task_id = null,
    reason = 'manual',
    speaker = 'shubh'
  } = {}) =>
    request('/api/voice/nudge', {
      method: 'POST',
      body: JSON.stringify({ language, task_id, reason, speaker })
    }),
  resetDemoData: () =>
    request('/api/demo/reset', {
      method: 'POST',
      body: JSON.stringify({ confirm: 'RESET_DEMO' })
    }),
  voiceCommandAudio: (
    blob,
    filename = 'voice.webm',
    {
      languageCode = 'unknown',
      mode = 'transcribe',
      contextTaskId = null,
      speaker = 'shubh'
    } = {}
  ) => {
    const formData = new FormData();
    formData.append('audio', blob, filename);
    formData.append('language_code', languageCode);
    formData.append('mode', mode);
    if (contextTaskId) formData.append('context_task_id', contextTaskId);
    if (speaker) formData.append('speaker', speaker);
    return request('/api/voice/command', {
      method: 'POST',
      body: formData
    });
  },
  voiceCommandText: ({
    textCommand,
    languageCode = 'unknown',
    contextTaskId = null,
    clarifyTaskId = null,
    speaker = 'shubh'
  }) =>
    request('/api/voice/command', {
      method: 'POST',
      body: JSON.stringify({
        text_command: textCommand,
        language_code: languageCode,
        ...(contextTaskId ? { context_task_id: contextTaskId } : {}),
        ...(clarifyTaskId ? { clarify_task_id: clarifyTaskId } : {}),
        speaker
      })
    })
};
