import type { Tok } from "../types";

/*
 * A deliberately small syntax highlighter for the code listings in the book: keywords, types,
 * strings, numbers, comments, preprocessor lines and x86 registers. Good enough for printed
 * listings, and it keeps a highlighter library out of the bundle.
 */

const words = (s: string) => new Set(s.split(/\s+/).filter(Boolean));

const C_LIKE =
  "auto break case char const continue default do double else enum extern float for goto if int long register return short signed sizeof static struct switch typedef union unsigned void volatile while bool true false";

const KEYWORDS: Record<string, Set<string>> = {
  c: words(C_LIKE + " NULL"),
  cpp: words(
    C_LIKE +
      " alignas class constexpr delete explicit friend inline namespace new nullptr operator private protected public template this throw try catch typename using virtual override final std string vector cout cin endl _asm __asm",
  ),
  csharp: words(
    "abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using var virtual void volatile while async await get set value yield record init nameof dynamic partial where",
  ),
  sql: words(
    "select from where insert into values update set delete create table primary key foreign references not null and or join inner left right outer full cross on group by order having as distinct count sum avg min max alter add drop index view unique default check between like in is exists union all asc desc limit top int integer varchar nvarchar char date datetime decimal numeric float text bit auto_increment identity constraint cascade case when then else end",
  ),
};

const REGISTERS = words(
  "eax ebx ecx edx esi edi esp ebp eip ax bx cx dx si di sp bp al ah bl bh cl ch dl dh cs ds es ss fs gs rax rbx rcx rdx rsi rdi rsp rbp",
);
const MNEMONICS = words(
  "mov movzx movsx lea add adc sub sbb mul imul div idiv inc dec neg cmp test and or xor not shl shr sal sar rol ror jmp je jne jz jnz jg jge jl jle ja jae jb jbe jc jnc js jns loop call ret push pop pushad popad nop cdq cwd cbw int xchg byte word dword ptr offset",
);

function normalize(lang?: string): string {
  const l = (lang ?? "").toLowerCase();
  if (l === "c#" || l === "cs") return "csharp";
  if (l === "c++") return "cpp";
  return l;
}

export const LANGUAGE_LABEL: Record<string, string> = {
  csharp: "C#",
  cpp: "C++",
  c: "C",
  sql: "SQL",
  xml: "XAML / XML",
  asm: "Assembly",
  text: "",
};

export function highlight(code: string, language?: string): Tok[][] {
  const lang = normalize(language);
  const keywords = KEYWORDS[lang];
  const lineComment = lang === "sql" ? "--" : lang === "asm" ? ";" : keywords ? "//" : null;
  const blockComments = lang === "c" || lang === "cpp" || lang === "csharp";
  const asmAware = lang === "cpp" || lang === "c" || lang === "asm";
  const caseInsensitive = lang === "sql" || lang === "asm";
  const plain = !keywords && lang !== "xml" && lang !== "asm";

  const lines = code.replace(/\r\n/g, "\n").replace(/\t/g, "    ").replace(/\s+$/, "").split("\n");
  let inBlock = false;

  return lines.map((line) => {
    const toks: Tok[] = [];
    const push = (cls: string, text: string) => {
      if (!text) return;
      const last = toks[toks.length - 1];
      if (last && last[0] === cls) last[1] += text;
      else toks.push([cls, text]);
    };
    if (plain) {
      push("", line);
      return toks;
    }

    let i = 0;
    if ((lang === "c" || lang === "cpp") && /^\s*#/.test(line)) {
      push("pre", line);
      return toks;
    }
    while (i < line.length) {
      const rest = line.slice(i);
      if (inBlock) {
        const end = rest.indexOf("*/");
        if (end < 0) {
          push("com", rest);
          break;
        }
        push("com", rest.slice(0, end + 2));
        i += end + 2;
        inBlock = false;
        continue;
      }
      if (lang === "xml") {
        const m =
          rest.match(/^<!--.*?(-->|$)/) ?? rest.match(/^<\/?[\w:.]+/) ?? rest.match(/^\/?>/) ?? rest.match(/^"[^"]*"?/) ?? rest.match(/^[\w:.]+(?==)/);
        if (m) {
          const t = m[0];
          push(t.startsWith("<!--") ? "com" : t.startsWith('"') ? "str" : t.startsWith("<") || t.endsWith(">") ? "kw" : "type", t);
          i += t.length;
        } else {
          push("", line[i]);
          i++;
        }
        continue;
      }
      if (lineComment && rest.startsWith(lineComment)) {
        push("com", rest);
        break;
      }
      if (blockComments && rest.startsWith("/*")) {
        inBlock = true;
        push("com", "/*");
        i += 2;
        continue;
      }
      const ch = line[i];
      if (ch === '"' || ch === "'") {
        let j = i + 1;
        while (j < line.length && line[j] !== ch) j += line[j] === "\\" ? 2 : 1;
        push("str", line.slice(i, j + 1));
        i = j + 1;
        continue;
      }
      const prev = i > 0 ? line[i - 1] : " ";
      if (/[0-9]/.test(ch) && !/[\w.]/.test(prev)) {
        const m = rest.match(/^(0x[0-9a-f]+|[0-9][0-9a-f]*h\b|\d+(\.\d+)?[a-z]*)/i);
        const t = m ? m[0] : ch;
        push("num", t);
        i += t.length;
        continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        const word = rest.match(/^[A-Za-z_]\w*/)![0];
        const key = caseInsensitive ? word.toLowerCase() : word;
        const lower = word.toLowerCase();
        let cls = "";
        if (keywords?.has(key)) cls = "kw";
        else if (asmAware && REGISTERS.has(lower)) cls = "reg";
        else if (asmAware && MNEMONICS.has(lower)) cls = "kw";
        else if (lang === "csharp" && /^[A-Z]/.test(word)) cls = "type";
        else if (line[i + word.length] === "(") cls = "fn";
        push(cls, word);
        i += word.length;
        continue;
      }
      push("", ch);
      i++;
    }
    return toks;
  });
}
