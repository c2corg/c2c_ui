/*
 * Extract untranslated string from .vue, .js and .ts files  and save them into a .pot file :
 *
 * https://www.gnu.org/software/gettext/manual/gettext.html
 *
 * Supported patterns in .vue, .js and .ts files :
 *
 *    $gettext('msgid')
 *    $gettext('msgid', 'msgctx')
 *    $gettext('msgid %{name}', { name }), $gettext('msgid', 'msgctx', { ... }): placeholders, noted for the translators
 *    $ngettext('msgid', 'msgid_plural', n, { ... }?): a plural message (msgid_plural, msgstr[n])
 *
 * Supported pattern in .vue file, inside <template /> part :
 *
 *    Any node that contains a v-translate directive.
 *    translate-context attribute is optional
 *    node must contains only one text node
 *
 *    Exemple :
 *
 *        <span v-translate>Hello</span>
 *        <span v-translate translate-context="World">Hello</span>
 *
 */

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';

import type { AttributeNode, DirectiveNode, ElementNode, TemplateChildNode, TextNode } from '@vue/compiler-core';
import { parse } from 'vue/compiler-sfc';

// node types of the template AST (@vue/compiler-core NodeTypes)
const NODETYPE_ELEMENT = 1;
const NODETYPE_TEXT = 2;
const NODETYPE_ATTRIBUTE = 6;
const NODETYPE_DIRECTIVE = 7;
// $gettext('msgid'), or with params: $gettext('msgid', { ... }) (a second argument that is no string)
const gettext_template1 = /\$gettext\(\s*'((?:[^']|\\')*?)'\s*(?:\)|,(?!\s*['"`]))/gm;
const gettext_template1b = /\$gettext\(\s*`((?:[^`$])*?)`\s*(?:\)|,(?!\s*['"`]))/gm;
// $gettext('msgid', 'msgctxt'), or with params: $gettext('msgid', 'msgctxt', { ... })
const gettext_template2 = /\$gettext\(\s*'((?:[^']|\\')*?)',\s*'([^']*?)'\s*[,)]/gm;
const gettext_template2b = /\$gettext\(\s*`((?:[^`$])*?)`,\s*`([^']*?)`\s*[,)]/gm;
// double quotes: Prettier keeps them for a message with an apostrophe
const gettext_template1c = /\$gettext\(\s*"((?:[^"\\]|\\.)*?)"\s*(?:\)|,(?!\s*['"`]))/gm;
const gettext_template2c = /\$gettext\(\s*"((?:[^"\\]|\\.)*?)",\s*'([^']*?)'\s*[,)]/gm;
// $ngettext('msgid', 'msgid_plural', n, params?), each message in single or double quotes
const QUOTED = `'((?:[^']|\\\\')*?)'|"((?:[^"\\\\]|\\\\.)*?)"`;
const ngettext_template = new RegExp(`\\$ngettext\\(\\s*(?:${QUOTED}),\\s*(?:${QUOTED})\\s*,`, 'gm');

/** A "Result" is a .pot item (msgctxt/msgid), with every associated meta-data */
class Result {
  msgctxt: string | undefined;
  msgid: string;
  // the plural message of $ngettext
  msgidPlural: string | undefined;
  files = new Set<string>();

  constructor(msgctxt: string | undefined, msgid: string) {
    this.msgctxt = msgctxt;
    this.msgid = msgid;
  }

  addFile(file: string) {
    this.files.add(file);
  }

  toString() {
    let result = '';
    // for the translators (a developer note on Transifex): the placeholders, replaced by values in the app
    const placeholders = [...new Set(`${this.msgid} ${this.msgidPlural ?? ''}`.match(/%\{\w+\}/g))];
    if (placeholders.length) {
      result += `#. Keep ${placeholders.join(', ')} as written (anywhere in the translation): replaced by a value\n`;
    }
    result += '#: ' + [...this.files].sort().join('\n#: ') + '\n';

    result += this.msgctxt ? `msgctxt "${this.msgctxt}"\n` : '';
    result += `msgid "${this.msgid}"\n`;
    if (this.msgidPlural !== undefined) {
      result += `msgid_plural "${this.msgidPlural}"\n`;
      result += `msgstr[0] ""\nmsgstr[1] ""\n`;
    } else {
      result += `msgstr ""\n`;
    }

    return result;
  }
}

class Process {
  // data is a simple key-value dict, where key
  data: Record<string, Result> = {};
  includeLineNumberInPositions = false;

  push(file: string, line: number | null, msgctxt: string | undefined, msgid: string, msgidPlural?: string) {
    // trim
    msgid = this.clean(msgid);

    // keep lower case msgid in first, at's it will be used for sorting
    const key = `${msgid.toLowerCase()}\u0002${msgid}\u0002${msgctxt}`;

    if (this.data[key] === undefined) {
      this.data[key] = new Result(msgctxt, msgid);
    }
    if (msgidPlural !== undefined) {
      this.data[key].msgidPlural = this.clean(msgidPlural);
    }

    const position = this.includeLineNumberInPositions ? `${file}:${line}` : file;
    this.data[key].addFile(position);
  }

  clean(msgid: string) {
    return (
      msgid
        .trim()
        .replace(/"/g, '&quot;')
        .replace(/\\/g, '&#x5C;')
        // remove new lines and duplicated spaces
        .replace(/\n/g, ' ')
        .replace(/\s+/g, ' ')
    );
  }

  addVueComponent(file: string, data: string) {
    this.parseTemplate(file, data);
    this.addScript(file, data);
  }

  addScript(file: string, data: string) {
    this.parseScript(file, data, gettext_template1);
    this.parseScript(file, data, gettext_template1b);
    this.parseScript(file, data, gettext_template2);
    this.parseScript(file, data, gettext_template2b);
    this.parseScript(file, data, gettext_template1c);
    this.parseScript(file, data, gettext_template2c);

    let msgData;
    while ((msgData = ngettext_template.exec(data)) !== null) {
      const unquote = (single?: string, double?: string) =>
        single !== undefined ? single.replace(/\\'/g, "'") : double!.replace(/\\"/g, '"');
      this.push(file, null, undefined, unquote(msgData[1], msgData[2]), unquote(msgData[3], msgData[4]));
    }
  }

  parseScript(file: string, data: string, regex: RegExp) {
    let msgData;
    while ((msgData = regex.exec(data)) !== null) {
      const msgid = msgData[1];
      const msgctxt = msgData[2];

      this.push(file, null, msgctxt, msgid.replace(/\\'/g, "'").replace(/\\"/g, '"'));
    }
  }

  parseTemplate(file: string, data: string) {
    const template = parse(data, { filename: file }).descriptor.template;

    if (template === null) {
      // eslint-disable-next-line no-console
      console.log(`${file} has no template`);
      return;
    }

    const visit = (node: TemplateChildNode) => {
      if (node.type !== NODETYPE_ELEMENT) {
        return;
      }

      const directive = node.props.find(
        (prop): prop is DirectiveNode => prop.type === NODETYPE_DIRECTIVE && prop.name === 'translate'
      );
      if (directive) {
        this.parseTranslateDirective(file, node, directive.loc.start.line);
      }

      node.children.forEach(visit);
    };

    template.ast!.children.forEach(visit);
  }

  parseTranslateDirective(file: string, node: ElementNode, line: number) {
    if (node.children.length !== 1) {
      throw new Error(`${file}: on line ${line}\nNodes with v-translate directive must contains only one child`);
    }

    if (node.children[0].type !== NODETYPE_TEXT) {
      throw new Error(`${file}: on line ${line}\nInterpolation is not yet supported. Please use $gettext`);
    }

    const context = node.props.find(
      (prop): prop is AttributeNode => prop.type === NODETYPE_ATTRIBUTE && prop.name === 'translate-context'
    );

    this.push(file, line, context?.value?.content, (node.children[0] as TextNode).content);
  }

  compute(file_or_dir: string) {
    if (statSync(file_or_dir).isDirectory()) {
      const files = readdirSync(file_or_dir);

      for (const file of files) {
        this.compute(file_or_dir + '/' + file);
      }
    } else if (file_or_dir.endsWith('.vue')) {
      const data = readFileSync(file_or_dir, 'utf8');
      this.addVueComponent(file_or_dir, data);
    } else if (
      (file_or_dir.endsWith('.js') || file_or_dir.endsWith('.ts')) &&
      !file_or_dir.endsWith('.d.ts') &&
      // the specs: their messages are test data
      !/\.spec\.[jt]s$/.test(file_or_dir)
    ) {
      const data = readFileSync(file_or_dir, 'utf8');
      this.addScript(file_or_dir, data);
    }
  }

  save(potFile: string) {
    const result = [];

    for (const key of Object.keys(this.data).sort()) {
      result.push(this.data[key].toString());
    }

    writeFileSync(potFile, result.join('\n'));
  }
}

/** The messages of the sources: each one with its context and the files using it (paths as given, from sourceDir) */
export function sourceMessages(sourceDir: string): { msgid: string; msgctxt: string | undefined; files: string[] }[] {
  const extraction = new Process();
  extraction.compute(sourceDir);
  return Object.values(extraction.data).map(({ msgid, msgctxt, files }) => ({ msgid, msgctxt, files: [...files] }));
}

export default function main(sourceDir: string, potFile: string) {
  const extraction = new Process();

  extraction.compute(sourceDir);
  extraction.save(potFile);

  // eslint-disable-next-line no-console
  console.log(`Process finished. ${Object.keys(extraction.data).length} messages extracted`);
}

// If running this module directly then call the main function.
if (import.meta.main) {
  main('src', 'src/translations/c2corg_ui-client.pot');
}
