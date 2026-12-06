/** OpenRouter's GPT-6.2 endpoints require reasoning and do not accept sampling overrides. */
export function isOpenRouterGpt62(model:string):boolean {
 return /^openai\/gpt-6\.2-(?:astra|sol)(?:[-:]|$)/u.test(model);
}
