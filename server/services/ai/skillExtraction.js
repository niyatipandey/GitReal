
const axios = require('axios');

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const REQUEST_TIMEOUT = 30000;

class SkillExtractionError extends Error {
    constructor(message, statusCode, code) {
        super(message);
        this.name = 'SkillExtractionError';
        this.statusCode = statusCode;
        this.code = code;
    }
}

const SYSTEM_PROMPT = `Extract technical skills from the resume text.

Rules:
1. Extract only skills and technologies explicitly mentioned in the resume.
2. Preserve skill names and category headings as written whenever possible.
3. Group skills under the categories used in the resume.
4. If the resume has no skill categories, create suitable categories based only on extracted skills.
5. Do not invent skills, infer proficiency, or add technologies that are not mentioned.
6. Exclude personal details, education, job titles, and general responsibilities.
7. Return valid JSON only, with category names as keys and arrays of skill names as values.
8. If no technical skills are found, return an empty JSON object: {}.
9. Examine the entire resume carefully, especially the complete technical skills section.
10. Extract every explicitly listed technical skill from every category. Do not skip categories or omit skills because they appear near the end of a section.
11. Preserve original category names and skill names whenever possible. Do not summarize, merge, or silently discard skills.
12. Check that every category and skill listed in the technical skills section is represented in the JSON output.
13. Do not infer additional skills from projects, job titles, or descriptions when extracting skills from the technical skills section.
14. Treat category headings and skill names as separate fields. A category heading must be a JSON key, and every skill listed beneath it must be an item in that category's array. Do not turn skill names into category headings.

Example:
{
    "Core": ["Data Structures & Algorithms", "State Management"],
    "AI / ML": ["Python", "TensorFlow"],
    "Frontend": ["React", "CSS"],
    "Cloud": ["AWS"]
}`;

function validateSkillsResult(result) {
    if (
        !result ||
        typeof result !== 'object' ||
        Array.isArray(result)
    ) {
        throw new SkillExtractionError(
            'AI returned an invalid skills structure',
            502,
            'INVALID_AI_RESPONSE'
        );
    }

    const validatedSkills = {};

    for (const [category, skills] of Object.entries(result)) {
        const cleanCategory = category.trim();

        if (
            !cleanCategory ||
            !Array.isArray(skills) ||
            !skills.every(
                skill =>
                    typeof skill === 'string' &&
                    skill.trim().length > 0
            )
        ) {
            throw new SkillExtractionError(
                'AI returned invalid skill categories or values',
                502,
                'INVALID_AI_RESPONSE'
            );
        }

        validatedSkills[cleanCategory] = skills.map(
            skill => skill.trim()
        );
    }

    return validatedSkills;
}

async function extractSkillsFromResume(resumeText) {
    if (
        typeof resumeText !== 'string' ||
        !resumeText.trim()
    ) {
        throw new SkillExtractionError(
            'Resume text is empty or invalid',
            400,
            'INVALID_RESUME_TEXT'
        );
    }

    const apiKey = process.env.OPEN_ROUTER_KEY;
    const model = process.env.OPENROUTER_MODEL;

    if (!apiKey || !model) {
        throw new SkillExtractionError(
            'AI extraction service is not configured',
            503,
            'AI_CONFIGURATION_ERROR'
        );
    }

    let response;

    try {
        response = await axios.post(
            OPENROUTER_URL,
            {
                model,
                response_format: {
                    type: 'json_object',
                    temperature: 0,
                    max_tokens: 2000,
                },
                messages: [
                    {
                        role: 'system',
                        content: SYSTEM_PROMPT
                    },
                    {
                        role: 'user',
                        content: resumeText
                    }
                ]
            },
            {
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    'Content-Type': 'application/json'
                },
                timeout: REQUEST_TIMEOUT
            }
        );
    } catch (error) {
        if (axios.isAxiosError(error)) {
            if (
                error.code === 'ECONNABORTED' ||
                error.code === 'ETIMEDOUT'
            ) {
                throw new SkillExtractionError(
                    'AI extraction request timed out',
                    504,
                    'AI_REQUEST_TIMEOUT'
                );
            }

            throw new SkillExtractionError(
                'AI extraction provider request failed',
                502,
                'AI_PROVIDER_ERROR'
            );
        }

        throw error;
    }

    const content = response.data?.choices?.[0]?.message?.content;

    if (typeof content !== 'string' || !content.trim()) {
        throw new SkillExtractionError(
            'AI provider returned an empty response',
            502,
            'EMPTY_AI_RESPONSE'
        );
    }

    let parsedResult;

    try {
        parsedResult = JSON.parse(content);
    } catch {
        throw new SkillExtractionError(
            'AI provider returned invalid JSON',
            502,
            'INVALID_AI_JSON'
        );
    }

    return validateSkillsResult(parsedResult);
}

module.exports = extractSkillsFromResume;
module.exports.SkillExtractionError = SkillExtractionError;
