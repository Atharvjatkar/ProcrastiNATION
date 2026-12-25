import { SarvamAIClient } from 'sarvamai';

const client = new SarvamAIClient({
  apiSubscriptionKey: process.env.SARVAM_API_KEY
});

const response = await client.chat.completions({
  model: 'sarvam-105b',
  messages: [
    {
      role: 'user',
      content: 'Say hello in one energetic sentence for ProcrastiNATION.'
    }
  ]
});

console.log(response.choices[0].message.content);
