// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ASK_AI_PROMPT, ASK_AI_PROMPT_VERSION } from '@castiron/core/text';

interface NodeFs {
  readonly readFileSync: (path: URL, encoding: 'utf8') => string;
}

const nodeFsSpecifier = 'node:' + 'fs';
const { readFileSync } = (await import(nodeFsSpecifier)) as unknown as NodeFs;

const CONTENT_URL = new URL('../../../../../../docs/design/content.md', import.meta.url);

/** The ```text block under the heading that starts `### 5.1 Prompt`, with LF line endings. */
function documentedPrompt(): string {
  const doc = readFileSync(CONTENT_URL, 'utf8').replace(/\r\n/g, '\n');
  const heading = doc.indexOf('### 5.1 Prompt');
  expect(heading).toBeGreaterThanOrEqual(0);
  const open = doc.indexOf('```text\n', heading);
  expect(open).toBeGreaterThan(heading);
  const start = open + '```text\n'.length;
  const close = doc.indexOf('\n```', start);
  expect(close).toBeGreaterThan(start);
  return doc.slice(start, close);
}

describe('ASK_AI_PROMPT', () => {
  it('is word for word the block in content.md section 5.1', () => {
    expect(ASK_AI_PROMPT).toBe(documentedPrompt());
  });

  it('has LF line endings, straight quotes and no trailing new line', () => {
    expect(ASK_AI_PROMPT).not.toContain('\r');
    expect(ASK_AI_PROMPT).not.toMatch(/[\u2018\u2019\u201C\u201D]/);
    expect(ASK_AI_PROMPT.endsWith('\n')).toBe(false);
  });

  it('is version 1', () => {
    expect(ASK_AI_PROMPT_VERSION).toBe(1);
  });
});
