// The messages the code translates are the ones extracted for Transifex: the extraction reads $gettext('...') calls
// with regular expressions, these specs read every call of the code with the TypeScript parser
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import ts from 'typescript';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { compileTemplate, parse } from 'vue/compiler-sfc';

import extractMessages from './extract-messages.ts';

type Call = { where: string; code: string; args: readonly ts.Expression[]; plural: boolean };

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = `${dir}/${name}`;
    if (statSync(path).isDirectory()) {
      return sourceFiles(path);
    }
    return /\.(vue|ts)$/.test(path) && !/\.(spec|d)\.ts$/.test(path) ? [path] : [];
  });

// the calls to $gettext or gettext in some code
const callsIn = (where: string, code: string): Call[] => {
  const source = ts.createSourceFile(where, code, ts.ScriptTarget.Latest, true);
  const calls: Call[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const name = ts.isIdentifier(callee)
        ? callee.text
        : ts.isPropertyAccessExpression(callee)
          ? callee.name.text
          : '';
      if ((name === '$gettext' || name === 'gettext' || name === '$ngettext') && node.arguments.length) {
        calls.push({
          where,
          code: node.getText(source).replace(/\s+/g, ' '),
          args: node.arguments,
          plural: name === '$ngettext',
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return calls;
};

// the calls of the app: scripts, and templates as compiled (v-translate elements are read by the extraction itself)
const appCalls = (): Call[] =>
  sourceFiles('src').flatMap((file) => {
    const content = readFileSync(file, 'utf8');
    if (file.endsWith('.ts')) {
      return callsIn(file, content);
    }
    const { descriptor } = parse(content, { filename: file });
    return [
      ...[descriptor.script, descriptor.scriptSetup].flatMap((block) => (block ? callsIn(file, block.content) : [])),
      ...(descriptor.template
        ? callsIn(file, compileTemplate({ source: descriptor.template.content, filename: file, id: file }).code)
        : []),
    ];
  });

const literal = (node?: ts.Expression) =>
  node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : undefined;

describe('message extraction', () => {
  let calls: Call[];
  let extracted: Set<string>;
  // per plural message, its plural form
  let plurals: Map<string, string>;
  let dir: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'messages-'));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    extractMessages('src', join(dir, 'messages.pot'));
    vi.restoreAllMocks();
    // per message, "<context>\u0004<message>", as escaped by the extraction
    extracted = new Set(
      readFileSync(join(dir, 'messages.pot'), 'utf8')
        .split(/\n\n+/)
        .map((entry) => {
          const msgid = /^msgid "(.*)"$/m.exec(entry)?.[1];
          return msgid === undefined ? '' : `${/^msgctxt "(.*)"$/m.exec(entry)?.[1] ?? ''}\u0004${msgid}`;
        })
    );
    plurals = new Map(
      readFileSync(join(dir, 'messages.pot'), 'utf8')
        .split(/\n\n+/)
        .flatMap((entry) => {
          const plural = /^msgid_plural "(.*)"$/m.exec(entry)?.[1];
          return plural === undefined ? [] : [[/^msgid "(.*)"$/m.exec(entry)![1], plural] as const];
        })
    );
    calls = appCalls();
  });

  afterAll(() => rmSync(dir, { recursive: true }));

  it('reads the calls of the app', () => {
    expect(calls.length).toBeGreaterThan(1000);
  });

  it('has no message chosen inside a call: cond ? $gettext(a) : $gettext(b) is extracted, $gettext(cond ? a : b) is not', () => {
    const inside = calls.filter(
      ({ args: [message] }) =>
        ts.isConditionalExpression(message) &&
        (literal(message.whenTrue) !== undefined || literal(message.whenFalse) !== undefined)
    );

    expect(inside.map(({ where, code }) => `${where}: ${code}`)).toEqual([]);
  });

  it('extracts every message written in a call', () => {
    const escape = (msgid: string) =>
      msgid.trim().replace(/"/g, '&quot;').replace(/\\/g, '&#x5C;').replace(/\s+/g, ' ');
    const missing = calls.filter(({ args: [message, context], plural }) => {
      const msgid = literal(message);
      if (plural) {
        const msgidPlural = literal(context);
        return msgid === undefined || msgidPlural === undefined || plurals.get(escape(msgid)) !== escape(msgidPlural);
      }
      // no context, or the params of the placeholders
      const msgctxt = context === undefined || ts.isObjectLiteralExpression(context) ? '' : literal(context);
      if (msgid === undefined || msgctxt === undefined) {
        // a message or context of the data: the fixed_strings_*.vue files list them
        return false;
      }
      return !extracted.has(`${msgctxt}\u0004${escape(msgid)}`);
    });

    expect(missing.map(({ where, code }) => `${where}: ${code}`)).toEqual([]);
  });
});
