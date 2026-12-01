/**
 * @purpose A minimal XML reader for SpreadsheetML parts with no DTD and no entity processing (012b AC-41)
 * @spec 012b
 *
 * Spec 012b §14.3 (TASK-319): XML parts are parsed with DTD and entity processing off, and a DTD
 * or an entity declaration refuses the file (XXE). This reader has no DTD processing to switch
 * off: any `<!DOCTYPE`, `<!ENTITY` or other `<!` declaration throws `XmlRefused("unsafe")`, and the
 * only references it decodes are XML's five predefined entities and numeric character references,
 * so nothing it reads can name a file or a URL. Element names keep their local part (`x:row` is
 * `row`); attributes keep their qualified name (`r:id`).
 */
export class XmlRefused extends Error {
  readonly reason: "unsafe" | "unreadable";
  constructor(reason: "unsafe" | "unreadable") {
    super(reason);
    this.reason = reason;
  }
}

export interface XmlElement {
  readonly name: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly children: (XmlElement | string)[];
}

const PREDEFINED: Readonly<Record<string, string>> = {
  lt: "<",
  gt: ">",
  amp: "&",
  quot: '"',
  apos: "'",
};

function decodeReferences(text: string): string {
  return text.replace(/&([^;&\s]{1,10});/gu, (_whole, ref: string) => {
    if (ref.startsWith("#x") || ref.startsWith("#X")) {
      const code = Number.parseInt(ref.slice(2), 16);
      return codePoint(code);
    }
    if (ref.startsWith("#"))
      return codePoint(Number.parseInt(ref.slice(1), 10));
    const value = PREDEFINED[ref];
    if (value === undefined) throw new XmlRefused("unsafe");
    return value;
  });
}

function codePoint(code: number): string {
  if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) {
    throw new XmlRefused("unreadable");
  }
  return String.fromCodePoint(code);
}

function localName(name: string): string {
  const colon = name.indexOf(":");
  return colon === -1 ? name : name.slice(colon + 1);
}

const ATTRIBUTE = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu;

function parseAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const match of source.matchAll(ATTRIBUTE)) {
    const [, name, double, single] = match;
    if (name !== undefined)
      attrs[name] = decodeReferences(double ?? single ?? "");
  }
  return attrs;
}

/** Does the text carry a DTD or an entity declaration anywhere? */
export function hasDeclaration(text: string): boolean {
  return /<!(?:DOCTYPE|ENTITY)/iu.test(text);
}

/** Parses one XML document into its root element. */
export function parseXml(text: string): XmlElement {
  if (hasDeclaration(text)) throw new XmlRefused("unsafe");
  const root: XmlElement = { name: "#document", attrs: {}, children: [] };
  const stack: XmlElement[] = [root];
  let index = 0;
  while (index < text.length) {
    const open = text.indexOf("<", index);
    const top = stack[stack.length - 1] ?? root;
    if (open === -1) {
      if (text.slice(index).trim() !== "") throw new XmlRefused("unreadable");
      break;
    }
    if (open > index)
      top.children.push(decodeReferences(text.slice(index, open)));
    if (text.startsWith("<?", open)) {
      const end = text.indexOf("?>", open);
      if (end === -1) throw new XmlRefused("unreadable");
      index = end + 2;
    } else if (text.startsWith("<!--", open)) {
      const end = text.indexOf("-->", open);
      if (end === -1) throw new XmlRefused("unreadable");
      index = end + 3;
    } else if (text.startsWith("<![CDATA[", open)) {
      const end = text.indexOf("]]>", open);
      if (end === -1) throw new XmlRefused("unreadable");
      top.children.push(text.slice(open + 9, end));
      index = end + 3;
    } else if (text.startsWith("<!", open)) {
      throw new XmlRefused("unsafe");
    } else if (text.startsWith("</", open)) {
      const end = text.indexOf(">", open);
      if (end === -1) throw new XmlRefused("unreadable");
      const name = localName(text.slice(open + 2, end).trim());
      const closed = stack.pop();
      if (closed === undefined || closed.name !== name || stack.length === 0) {
        throw new XmlRefused("unreadable");
      }
      index = end + 1;
    } else {
      const end = text.indexOf(">", open);
      if (end === -1) throw new XmlRefused("unreadable");
      const selfClosing = text[end - 1] === "/";
      const body = text.slice(open + 1, selfClosing ? end - 1 : end);
      const space = body.search(/\s/u);
      const rawName = space === -1 ? body : body.slice(0, space);
      const element: XmlElement = {
        name: localName(rawName),
        attrs: parseAttributes(space === -1 ? "" : body.slice(space)),
        children: [],
      };
      top.children.push(element);
      if (!selfClosing) stack.push(element);
      index = end + 1;
    }
  }
  if (stack.length !== 1) throw new XmlRefused("unreadable");
  const element = root.children.find(
    (child): child is XmlElement => typeof child !== "string",
  );
  if (element === undefined) throw new XmlRefused("unreadable");
  return element;
}

/** The element children of `element` named `name`. */
export function childrenNamed(element: XmlElement, name: string): XmlElement[] {
  return element.children.filter(
    (child): child is XmlElement =>
      typeof child !== "string" && child.name === name,
  );
}

export function firstChild(
  element: XmlElement,
  name: string,
): XmlElement | undefined {
  return childrenNamed(element, name)[0];
}

/** The concatenated text of an element and its descendants, skipping `skip` subtrees. */
export function textOf(
  element: XmlElement,
  skip: readonly string[] = [],
): string {
  return element.children
    .map((child) =>
      typeof child === "string"
        ? child
        : skip.includes(child.name)
          ? ""
          : textOf(child, skip),
    )
    .join("");
}

/** Escapes text for an XML text node or attribute value. */
export function escapeXml(value: string): string {
  return value
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")
    .replace(/"/gu, "&quot;");
}
