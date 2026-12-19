/** A model you supply: takes one prompt, returns its text answer. The package never picks or calls a provider itself. */
export type Model = (prompt: string) => Promise<string>;

export interface AuditInput {
  issue: string;
  criterionId: string;
  criterionText: string;
  /** The text of the test(s) that claim the criterion, or their diff. Never the coding agent's own summary. */
  testDiff: string;
  /** Test titles and statuses from the report. */
  report: { title: string; status: string }[];
}

export type Stance = 'agrees' | 'doubtful' | 'cannot-tell';

export interface Advice {
  criterionId: string;
  stance: Stance;
  /** Plain text, at most 300 characters, control characters removed. */
  reason: string;
  /** Always true: advice never changes a verdict. */
  advisory: true;
}

export interface AuditOptions {
  /** Longest test text sent to the model (characters). Default 8000. */
  maxChars?: number;
  /** Cost bound: audits at most this many calls per run. Default 50. */
  maxCalls?: number;
}

export function buildPrompt(input: AuditInput, maxChars?: number): string;
export function parseAdvice(criterionId: string, answer: string): Advice;
export function auditOne(model: Model, input: AuditInput, options?: AuditOptions): Promise<Advice>;
export function auditAll(model: Model, inputs: AuditInput[], options?: AuditOptions): Promise<Advice[]>;
/** The file the core reads: `{ schemaVersion: 1, issue, advice: Advice[] }`. */
export function adviceFile(issue: string, advice: Advice[]): string;
