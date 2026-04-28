import { describe, it, expect, vi, beforeEach } from 'vitest';
const Intel = require('../intelligence');

describe('Intelligence Module', () => {
  let mockClient;

  beforeEach(() => {
    // Manual Mock Object
    mockClient = {
      chat: {
        completions: {
          create: vi.fn().mockResolvedValue({
            choices: [{ message: { content: 'Question 1\nQuestion 2\nQuestion 3' } }]
          })
        }
      }
    };
    Intel.initAI('fake-key', mockClient);
  });

  it('should set and get JD profile', () => {
    const jd = "Senior React Developer";
    Intel.setJDProfile(jd);
    expect(Intel.getJDProfile()).toBe(jd);
  });

  it('should generate question options', async () => {
    const options = await Intel.generateQuestionOptions("How do you handle state?");
    expect(options).toHaveLength(3);
    expect(options[0]).toBe('Question 1');
  });

  it('should generate suggestions with chunks', async () => {
    mockClient.chat.completions.create.mockResolvedValueOnce({
      [Symbol.asyncIterator]: async function* () {
        yield { choices: [{ delta: { content: 'This ' } }] };
        yield { choices: [{ delta: { content: 'is a test' } }] };
      }
    });

    let chunks = [];
    await Intel.generateSuggestions("test question", "test context", "Standard", (text, isFinal) => {
        chunks.push(text);
    });

    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks[chunks.length - 1]).toContain('This is a test');
  });

  it('should prioritize literal extraction for Interviewer questions', async () => {
    const literalQuestion = "What is JavaScript?";
    mockClient.chat.completions.create.mockResolvedValueOnce({
      choices: [{ message: { content: `${literalQuestion}\nHow JS works\nJS History` } }]
    });

    const options = await Intel.generateQuestionOptions(`I: ${literalQuestion}`);
    expect(options[0]).toBe(literalQuestion);
  });
});
