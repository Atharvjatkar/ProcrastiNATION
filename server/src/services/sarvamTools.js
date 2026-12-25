export const SARVAM_AGENT_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'create_task',
      description: 'Create a prioritized task with micro-subtasks, deadline, and time estimate.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          priority: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
          category: { type: 'string', enum: ['study', 'work', 'life', 'creative', 'admin'] },
          due_at: { type: 'string', description: 'ISO-8601 deadline or empty' },
          estimated_minutes: { type: 'number' },
          scheduled_slot: { type: 'string' },
          subtasks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                estimated_minutes: { type: 'number' }
              },
              required: ['title']
            }
          }
        },
        required: ['title', 'priority', 'estimated_minutes']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'update_task',
      description: 'Update an existing task priority, status, deadline, or schedule.',
      parameters: {
        type: 'object',
        properties: {
          task_id: { type: 'string' },
          task_title: { type: 'string' },
          title: { type: 'string' },
          priority: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
          status: { type: 'string', enum: ['todo', 'in_progress', 'done'] },
          due_at: { type: 'string' },
          estimated_minutes: { type: 'number' },
          scheduled_slot: { type: 'string' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'generate_draft',
      description: 'Generate a real draft artifact (study notes, presentation outline, email draft, or starter draft).',
      parameters: {
        type: 'object',
        properties: {
          draft_type: {
            type: 'string',
            enum: ['study_notes', 'presentation_outline', 'email_draft', 'starter_draft']
          },
          topic: { type: 'string' },
          task_title: { type: 'string' },
          to_hint: { type: 'string' },
          subject: { type: 'string' },
          context: { type: 'string' },
          slide_count: { type: 'number' }
        },
        required: ['draft_type', 'topic']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'start_focus',
      description: 'Launch a distraction-free focus sprint on a specific task.',
      parameters: {
        type: 'object',
        properties: {
          task_id: { type: 'string' },
          task_title: { type: 'string' },
          duration_minutes: { type: 'number' },
          goal: { type: 'string' }
        },
        required: ['duration_minutes']
      }
    }
  }
];
