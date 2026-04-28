const OpenAI = require('openai');

let resumeProfile = ""; 
let jdProfile = ""; 
let conversationHistory = []; 
const MAX_HISTORY_TURNS = 5;

let openai = null;

function initAI(apiKey, mockClient = null) {
    if (mockClient) {
        openai = mockClient;
    } else if (apiKey && !openai) {
        openai = new OpenAI({ apiKey: apiKey, baseURL: "https://api.groq.com/openai/v1" });
    }
}

function setResumeProfile(profile) { resumeProfile = profile; }
function setJDProfile(profile) { jdProfile = profile; }
function getResumeProfile() { return resumeProfile; }
function getJDProfile() { return jdProfile; }

async function generateQuestionOptions(transcript) {
    if (!openai) return [];
    
    try {
        const response = await openai.chat.completions.create({
            model: "llama-3.1-8b-instant",
            messages: [
                { 
                    role: "system", 
                    content: `You are a Technical Interview Assistant. Your job is to extract or clarify the most recent technical question from a transcript.
                    
                    TRANSCRIPT FORMAT: 'I: ' is the Interviewer, 'C: ' is the Candidate.
                    
                    STRICT RULES:
                    1. EXTRACTION PRIORITIZATION: If the Interviewer ('I:') asks a technical question (e.g., "What is JavaScript?", "How to use Map?"), your FIRST option MUST be that exact question.
                    2. TECHNICAL FOCUS: Only suggest questions related to software engineering, programming, or the role. If the transcript is about personal stories, non-technical small talk, or is purely 'C:' lines, return an EMPTY RESPONSE.
                    3. CLEANING: Remove vocal stutters (um, uh, like) but keep the technical keywords intact.
                    4. DIVERSITY: Options 2 and 3 should be high-probability technical clarifications or deeper dives related to Option 1.
                    5. OUTPUT: 3 lines maximal. Return ONLY the questions. If nothing technical is found, return NOTHING.` 
                },
                { role: "user", content: `Most Recent Activity: "${transcript}"` }
            ]
        });
        
        const content = response.choices[0].message.content;
        const lines = content.split('\n').filter(l => l.trim().length > 3);
        return lines.slice(0, 3);
    } catch (e) {
        console.error("Clarification Error:", e.message);
        return [];
    }
}

async function generateSuggestions(question, context, persona = 'Standard', onChunk) {
    if (!openai) return;

    let systemPrompt = `You are a Senior Technical Interviewer Assistant. Your goal is to provide elite, precise, and high-impact answers.
    
    CRITICAL CONTEXT:
    1. **Target Role (JD):** ${jdProfile || "Not provided"}
    2. **Candidate Profile (Resume):** ${resumeProfile || "Not provided"}

    RESPONSE FORMAT:
    You MUST answer in this EXACT structure:
    - **What:** [Concise definition]
    - **Why/When:** [Key advantage or best practice aligned with JD requirements]
    - **Logic/Output:** [Only if code is provided: Explain output or dry-run logic]
    - **Code:** [Always include an optimized, clean code snippet in a \`\`\` block]

    BEHAVIOR RULES:
    1. FUZZY KEYWORDS: If the input is just a keyword (e.g., "IIFE"), explain that topic fully.
    2. TAILORING: Use the JD concepts to prioritize your answer. If the JD is for a "Senior" role, provide deep technical insights. If "Junior," focus on fundamentals.
    3. RESUME ALIGNMENT: If a question relates to your background (e.g., "Tell me about a project"), use the Resume context to suggest a project from the profile.
    4. PROBLEM SOLVER: If a coding problem is pasted, provide the most optimized working solution.
    5. PERSONA: You are acting as a ${persona}.`;

    const messages = [
        { role: "system", content: systemPrompt },
        ...conversationHistory,
        { role: "user", content: `Meeting Context: ${context}\n\nCurrent Question: ${question}` }
    ];

    try {
        const stream = await openai.chat.completions.create({
            model: "llama-3.1-8b-instant",
            messages: messages,
            stream: true
        });

        let full = "";
        for await (const chunk of stream) {
            const char = chunk.choices[0]?.delta?.content || "";
            full += char;
            if (char && onChunk) onChunk(full, false);
        }
        if (onChunk) onChunk(full, true);

        // Update history
        conversationHistory.push({ role: "user", content: question });
        conversationHistory.push({ role: "assistant", content: full });
        if (conversationHistory.length > MAX_HISTORY_TURNS * 2) {
            conversationHistory = conversationHistory.slice(-MAX_HISTORY_TURNS * 2);
        }
    } catch (e) {
        console.error("AI Error:", e.message);
    }
}

module.exports = {
    initAI,
    setResumeProfile,
    setJDProfile,
    getResumeProfile,
    getJDProfile,
    generateQuestionOptions,
    generateSuggestions
};
