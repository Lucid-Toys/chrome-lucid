/**
 * Markdown support for Lucid Notepad
 *
 * Handles live markdown conversion in a contenteditable element.
 * Converts raw markdown to styled HTML on trigger (Enter, Space, Arrow keys, blur).
 * Reverts formatted elements back to markdown for editing when cursor pauses on them.
 */

// Track edit mode state
let isInEditMode = false
let justConvertedTimestamp = 0
let currentEditingType = null

// Conversion triggers by content type
const enterConvertTypes = ['heading', 'blockquote']
const doubleEnterConvertTypes = ['unorderedList', 'orderedList']
const spaceConvertTypes = ['bold', 'italic', 'boldItalic', 'link', 'strikethrough', 'image', 'inlineCode']

/**
 * Markdown pattern definitions for detection and conversion.
 * Order matters — more specific patterns (boldItalic, image) must come before
 * less specific ones (bold/italic, link). The link regex uses a negative
 * lookbehind for '!' so it won't match inside image syntax.
 */
const markdownPatterns = [
  // Block-level patterns
  {
    name: 'heading',
    detect: /^#{1,6}\s+.+$/,
    match: /^(#{1,6})\s+(.+)$/,
    convert: (match) => {
      const heading = document.createElement('h' + match[1].length)
      heading.textContent = match[2]
      return heading
    },
    toMarkdown: (el) => {
      const level = parseInt(el.tagName.match(/^H([1-6])$/i)?.[1])
      return level ? '#'.repeat(level) + ' ' + el.textContent : null
    },
    isElement: (el) => /^H[1-6]$/i.test(el.tagName),
    prefixLength: (md) => md.match(/^#{1,6}\s/)?.[0].length || 0
  },
  {
    name: 'blockquote',
    detect: /^>\s+.+$/,
    match: /^>\s+(.+)$/,
    convert: (match) => {
      const bq = document.createElement('blockquote')
      bq.textContent = match[1]
      return bq
    },
    toMarkdown: (el) => '> ' + el.textContent,
    isElement: (el) => el.tagName === 'BLOCKQUOTE',
    prefixLength: () => 2
  },
  {
    name: 'unorderedList',
    detect: /^([\s\u00A0]*)[\*\-]\s+.+$/,
    match: /^([\s\u00A0]*)([\*\-])\s+(.+)$/,
    convert: (match) => {
      const li = document.createElement('li')
      li.textContent = match[3]
      li.dataset.marker = match[2]
      const indent = Math.floor(match[1].length / 2)
      if (indent > 0) li.dataset.indent = indent
      return li
    },
    toMarkdown: (el) => {
      const indent = parseInt(el.dataset.indent || '0')
      return '  '.repeat(indent) + (el.dataset.marker || '*') + ' ' + el.textContent
    },
    isElement: (el) => el.tagName === 'LI' && !el.dataset.ordered,
    prefixLength: (md) => {
      const match = md.match(/^([\s\u00A0]*)([\*\-])\s/)
      return match ? match[0].length : 2
    }
  },
  {
    name: 'orderedList',
    detect: /^([\s\u00A0]*)\d+\.\s+.+$/,
    match: /^([\s\u00A0]*)(\d+)\.\s+(.+)$/,
    convert: (match) => {
      const li = document.createElement('li')
      li.textContent = match[3]
      li.dataset.ordered = 'true'
      li.dataset.number = match[2]
      const indent = Math.floor(match[1].length / 2)
      if (indent > 0) li.dataset.indent = indent
      return li
    },
    toMarkdown: (el) => {
      const indent = parseInt(el.dataset.indent || '0')
      return '  '.repeat(indent) + (el.dataset.number || '1') + '. ' + el.textContent
    },
    isElement: (el) => el.tagName === 'LI' && el.dataset.ordered === 'true',
    prefixLength: (md) => {
      const match = md.match(/^([\s\u00A0]*)\d+\.\s/)
      return match ? match[0].length : 3
    }
  },
  // Inline patterns
  {
    name: 'image',
    detect: /!\[[^\]]*\]\([^)]+\)/,
    match: /!\[([^\]]*)\]\(([^)]+)\)/,
    convert: (match) => {
      const img = document.createElement('img')
      img.src = match[2]
      img.alt = match[1] || ''
      img.title = match[1] || ''
      return img
    },
    toMarkdown: (el) => `![${el.alt || ''}](${el.getAttribute('src')})`,
    isElement: (el) => el.tagName === 'IMG' && el.getAttribute('src'),
    prefixLength: () => 2
  },
  {
    name: 'link',
    detect: /(?<!!)\[[^\]]+\]\([^)]+\)/,
    match: /(?<!!)\[([^\]]+)\]\(([^)]+)\)/,
    convert: (match) => {
      const link = document.createElement('a')
      link.href = match[2]
      link.target = '_blank'
      link.rel = 'noopener'
      link.textContent = match[1]
      return link
    },
    toMarkdown: (el) => `[${el.textContent}](${el.getAttribute('href')})`,
    isElement: (el) => el.tagName === 'A' && el.getAttribute('href'),
    prefixLength: () => 1
  },
  {
    name: 'boldItalic',
    detect: /\*\*\*([^*]+|\*(?!\*\*))+\*\*\*/,
    match: /\*\*\*((?:[^*]+|\*(?!\*\*))+)\*\*\*/,
    convert: (match) => {
      const strong = document.createElement('strong')
      const em = document.createElement('em')
      em.textContent = match[1]
      strong.appendChild(em)
      return strong
    },
    toMarkdown: (el) => {
      if ((el.tagName === 'STRONG' && el.firstChild?.tagName === 'EM') ||
          (el.tagName === 'EM' && el.firstChild?.tagName === 'STRONG')) {
        return `***${el.textContent}***`
      }
      return null
    },
    isElement: (el) => {
      return (el.tagName === 'STRONG' && el.firstChild?.tagName === 'EM') ||
             (el.tagName === 'EM' && el.firstChild?.tagName === 'STRONG')
    },
    prefixLength: () => 3
  },
  {
    name: 'bold',
    detect: /(?<!\*)\*\*(?!\*)[^*]+\*\*(?!\*)/,
    match: /(?<!\*)\*\*(?!\*)([^*]+)\*\*(?!\*)/,
    convert: (match) => {
      const strong = document.createElement('strong')
      strong.textContent = match[1]
      return strong
    },
    toMarkdown: (el) => `**${el.textContent}**`,
    isElement: (el) => (el.tagName === 'STRONG' || el.tagName === 'B') &&
                       !(el.firstChild?.tagName === 'EM'),
    prefixLength: () => 2
  },
  {
    name: 'italic',
    detect: /(?<!\*)\*(?!\*)[^*]+\*(?!\*)/,
    match: /(?<!\*)\*(?!\*)([^*]+)\*(?!\*)/,
    convert: (match) => {
      const em = document.createElement('em')
      em.textContent = match[1]
      return em
    },
    toMarkdown: (el) => `*${el.textContent}*`,
    isElement: (el) => (el.tagName === 'EM' || el.tagName === 'I') &&
                       !(el.firstChild?.tagName === 'STRONG'),
    prefixLength: () => 1
  },
  {
    name: 'strikethrough',
    detect: /~~[^~]+~~/,
    match: /~~([^~]+)~~/,
    convert: (match) => {
      const s = document.createElement('s')
      s.textContent = match[1]
      return s
    },
    toMarkdown: (el) => `~~${el.textContent}~~`,
    isElement: (el) => el.tagName === 'S' || el.tagName === 'DEL' || el.tagName === 'STRIKE',
    prefixLength: () => 2
  },
  {
    name: 'inlineCode',
    detect: /`[^`]+`/,
    match: /`([^`]+)`/,
    convert: (match) => {
      const code = document.createElement('code')
      code.textContent = match[1]
      return code
    },
    toMarkdown: (el) => '`' + el.textContent + '`',
    isElement: (el) => el.tagName === 'CODE',
    prefixLength: () => 1
  }
]

const blockPatterns = ['heading', 'blockquote', 'unorderedList', 'orderedList']

// --- Pattern utilities ---

function getMarkdownFromElement(element) {
  if (!element) return null
  if (element.tagName === 'TABLE') return getTableMarkdown(element).markdown
  for (const pattern of markdownPatterns) {
    if (pattern.isElement(element)) return pattern.toMarkdown(element)
  }
  return null
}

function revertToMarkdown(element) {
  const markdown = getMarkdownFromElement(element)
  if (!markdown) return false
  const textNode = document.createTextNode(markdown)
  if (element.tagName === 'TABLE') {
    const source = document.createElement('div')
    source.dataset.markdownTable = 'true'
    source.appendChild(textNode)
    element.replaceWith(source)
  } else {
    element.parentNode.replaceChild(textNode, element)
  }
  return textNode
}

function getTableMarkdown(table, cursorRange) {
  let markdown = ''
  let cursorOffset = 2

  function escapeCell(text) {
    return text.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
  }

  function readCell(cell) {
    let text = ''
    let offset = null

    function visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (cursorRange?.startContainer === node) {
          offset = text.length + escapeCell(node.textContent.slice(0, cursorRange.startOffset)).length
        }
        text += escapeCell(node.textContent)
        return
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return
      const formatted = getMarkdownFromElement(node)
      if (formatted) {
        if (cursorRange && node.contains(cursorRange.startContainer)) {
          const prefix = document.createRange()
          prefix.selectNodeContents(node)
          prefix.setEnd(cursorRange.startContainer, cursorRange.startOffset)
          offset = text.length + escapeCell(
            formatted.slice(0, getPatternPrefixLength(formatted)) + prefix.toString()
          ).length
        }
        text += escapeCell(formatted)
        return
      }
      if (node.tagName === 'BR') text += ' '
      for (let i = 0; i <= node.childNodes.length; i++) {
        if (cursorRange?.startContainer === node && cursorRange.startOffset === i) offset = text.length
        if (i < node.childNodes.length) visit(node.childNodes[i])
      }
    }

    visit(cell)
    return { text, offset }
  }

  Array.from(table.rows).forEach((row, rowIndex) => {
    if (rowIndex > 0) markdown += '\n'
    let line = '| '
    Array.from(row.cells).forEach((cell, index) => {
      const value = readCell(cell)
      if (value.offset !== null) cursorOffset = markdown.length + line.length + value.offset
      line += value.text + ' |' + (index < row.cells.length - 1 ? ' ' : '')
    })
    markdown += line
    if (rowIndex === 0) {
      const delimiters = Array.from(row.cells, cell => {
        if (cell.style.textAlign === 'center') return ':---:'
        if (cell.style.textAlign === 'right') return '---:'
        return cell.style.textAlign === 'left' ? ':---' : '---'
      })
      markdown += '\n| ' + delimiters.join(' | ') + ' |'
    }
  })

  return { markdown, cursorOffset }
}

function isFormattedElement(element) {
  if (!element || element.nodeType !== Node.ELEMENT_NODE) return false
  return markdownPatterns.some(p => p.isElement(element))
}

function getPatternPrefixLength(markdown) {
  for (const pattern of markdownPatterns) {
    if (pattern.detect.test(markdown)) return pattern.prefixLength(markdown)
  }
  return 0
}

/**
 * Finds cursor position relative to markdown syntax in a text string.
 * Pattern array order handles priority (boldItalic before bold, image before link).
 */
function getMarkdownPositionInText(text, offset) {
  for (const pattern of markdownPatterns) {
    const regex = new RegExp(pattern.match.source, 'g')
    let match
    while ((match = regex.exec(text)) !== null) {
      const start = match.index
      const end = start + match[0].length
      if (offset > start && offset < end) return { position: 'inside', type: pattern.name }
      if (offset === start) return { position: 'before', type: pattern.name }
      if (offset === end) return { position: 'after', type: pattern.name }
    }
  }
  return { position: 'none', type: null }
}

// --- Cursor & DOM utilities ---

function getFormattedElementAtCursor(notepad) {
  const selection = window.getSelection()
  if (!selection.rangeCount) return null

  const range = selection.getRangeAt(0)
  let node = range.startContainer
  const offset = range.startOffset
  const container = node.nodeType === Node.TEXT_NODE ? node.parentElement : node
  const table = container.closest('table')
  if (table && notepad.contains(table)) return table

  if (node.nodeType === Node.TEXT_NODE) {
    const parent = node.parentElement
    if (parent && parent !== notepad && isFormattedElement(parent)) return parent
    const grandparent = parent?.parentElement
    if (grandparent && grandparent !== notepad && isFormattedElement(grandparent)) return grandparent
    node = parent
  }

  while (node && node !== notepad && node !== document.body) {
    if (isFormattedElement(node)) return node
    node = node.parentElement
  }

  if (range.startContainer.nodeType === Node.TEXT_NODE) {
    const prevSibling = range.startContainer.previousSibling
    if (offset === 0 && isFormattedElement(prevSibling)) return prevSibling
  }

  if (range.startContainer === notepad) {
    const childBeforeOffset = notepad.childNodes[offset - 1]
    if (isFormattedElement(childBeforeOffset)) return childBeforeOffset
  }

  return null
}

function getCursorMarkdownPositionAndType(notepad) {
  const selection = window.getSelection()
  if (!selection.rangeCount) return { position: 'none', type: null }
  const range = selection.getRangeAt(0)
  const node = range.startContainer
  if (node.nodeType !== Node.TEXT_NODE) return { position: 'none', type: null }
  return getMarkdownPositionInText(node.textContent, range.startOffset)
}

/**
 * Checks if cursor is at the end of a formatted element.
 * Returns the formatted element if so, or null.
 */
function isAtEndOfFormattedElement(node, offset, notepad) {
  if (node.nodeType === Node.TEXT_NODE) {
    const parent = node.parentElement
    if (parent && parent !== notepad && isFormattedElement(parent) &&
        offset === node.textContent.length && node === parent.lastChild) {
      return parent
    }
  }
  if (node.nodeType === Node.ELEMENT_NODE && isFormattedElement(node) &&
      offset === node.childNodes.length) {
    return node
  }
  return null
}

/**
 * Moves cursor outside a formatted element, optionally inserting a space.
 */
function escapeFormattedElement(element, selection, insertSpace) {
  let nextSibling = element.nextSibling
  if (!nextSibling || nextSibling.nodeType !== Node.TEXT_NODE) {
    nextSibling = document.createTextNode(insertSpace ? ' ' : '')
    element.parentNode.insertBefore(nextSibling, element.nextSibling)
  } else if (insertSpace) {
    nextSibling.textContent = ' ' + nextSibling.textContent
  }

  const range = document.createRange()
  range.setStart(nextSibling, insertSpace ? 1 : 0)
  range.collapse(true)
  selection.removeAllRanges()
  selection.addRange(range)
}

// --- Edit mode ---

function enterEditMode(element, notepad, saveCallback) {
  if (!element || isInEditMode) return

  const selection = window.getSelection()
  const isTable = element.tagName === 'TABLE'
  let cursorOffset = 0
  if (selection.rangeCount) {
    const range = selection.getRangeAt(0)
    if (element.contains(range.startContainer) || element === range.startContainer) {
      cursorOffset = isTable ? getTableMarkdown(element, range).cursorOffset : range.startOffset
    }
  }

  const textNode = revertToMarkdown(element)
  if (!textNode) return

  isInEditMode = true
  if (isTable) currentEditingType = 'table'
  const prefixLength = isTable ? 0 : getPatternPrefixLength(textNode.textContent)
  const newOffset = Math.max(0, Math.min(prefixLength + cursorOffset, textNode.textContent.length))

  const range = document.createRange()
  range.setStart(textNode, newOffset)
  range.collapse(true)
  selection.removeAllRanges()
  selection.addRange(range)
  saveCallback()
}

// --- Conversion ---

function splitTableRow(text) {
  const source = text.trim()
  const cells = []
  let cell = ''
  let separators = 0
  let endsWithSeparator = false

  for (let i = 0; i < source.length; i++) {
    const character = source[i]
    endsWithSeparator = false
    if (character === '\\' && i + 1 < source.length) {
      cell += character + source[++i]
    } else if (character === '|') {
      cells.push(cell.trim())
      cell = ''
      separators++
      endsWithSeparator = true
    } else {
      cell += character
    }
  }

  if (!separators) return null
  cells.push(cell.trim())
  if (source.startsWith('|')) cells.shift()
  if (endsWithSeparator) cells.pop()
  return cells.length ? cells : null
}

function getTableLines(notepad) {
  const lines = []
  let line = { text: '', start: null, end: null }

  function finishLine() {
    lines.push(line)
    line = { text: '', start: null, end: null }
  }

  function append(text, start, end) {
    if (!line.start) line.start = start
    line.text += text
    line.end = end
  }

  function visit(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const parts = node.textContent.split('\n')
      let offset = 0
      parts.forEach((part, index) => {
        append(part, [node, offset], [node, offset + part.length])
        offset += part.length + 1
        if (index < parts.length - 1) finishLine()
      })
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    if (node.tagName === 'BR') {
      finishLine()
      return
    }
    if (node.matches('table, pre, blockquote, li, ul, ol, h1, h2, h3, h4, h5, h6')) {
      if (line.start) finishLine()
      finishLine()
      return
    }
    if (node.matches('div, p')) {
      if (line.start) finishLine()
      const firstIndex = lines.length
      for (const child of node.childNodes) visit(child)
      if (line.start || lines.length === firstIndex) finishLine()
      const firstLine = lines[firstIndex]
      const lastLine = lines[lines.length - 1]
      const index = Array.prototype.indexOf.call(node.parentNode.childNodes, node)
      if (firstLine.start) firstLine.start = [node.parentNode, index]
      if (lastLine.end) lastLine.end = [node.parentNode, index + 1]
      return
    }
    if (isFormattedElement(node)) {
      const index = Array.prototype.indexOf.call(node.parentNode.childNodes, node)
      append(getMarkdownFromElement(node), [node.parentNode, index], [node.parentNode, index + 1])
      return
    }
    for (const child of node.childNodes) visit(child)
  }

  for (const child of notepad.childNodes) visit(child)
  if (line.start) finishLine()
  return lines
}

function convertTablesInNotepad(notepad) {
  const lines = getTableLines(notepad)
  const tables = []

  for (let i = 0; i < lines.length - 1; i++) {
    const headers = splitTableRow(lines[i].text)
    const delimiters = splitTableRow(lines[i + 1].text)
    if (!headers || !delimiters || headers.length !== delimiters.length ||
        !delimiters.every(cell => /^:?-{3,}:?$/.test(cell))) continue

    const table = document.createElement('table')
    const header = table.createTHead().insertRow()
    const body = table.createTBody()
    const alignments = delimiters.map(cell =>
      cell.startsWith(':') ? (cell.endsWith(':') ? 'center' : 'left') :
        (cell.endsWith(':') ? 'right' : '')
    )

    function appendCells(row, cells, tagName) {
      headers.forEach((_, index) => {
        const cell = document.createElement(tagName)
        cell.textContent = (cells[index] || '').replace(/\\([\\|])/g, '$1')
        if (tagName === 'th') cell.scope = 'col'
        if (alignments[index]) cell.style.textAlign = alignments[index]
        row.appendChild(cell)
      })
    }

    appendCells(header, headers, 'th')
    let end = i + 1
    while (end + 1 < lines.length) {
      const cells = splitTableRow(lines[end + 1].text)
      if (!cells) break
      appendCells(body.insertRow(), cells, 'td')
      end++
    }

    const range = document.createRange()
    range.setStart(...lines[i].start)
    range.setEnd(...lines[end].end)
    tables.push({ range, table })
    i = end
  }

  for (const { range, table } of tables.reverse()) {
    range.deleteContents()
    range.insertNode(table)
    if (!table.nextSibling ||
        (table.nextSibling.nodeType === Node.TEXT_NODE &&
         !table.nextSibling.textContent && !table.nextSibling.nextSibling)) {
      const paragraph = document.createElement('div')
      paragraph.appendChild(document.createElement('br'))
      table.after(paragraph)
    }
  }
  return tables.length > 0
}

function convertAllMarkdownInNotepad(notepad, saveCallback) {
  const tablesConverted = convertTablesInNotepad(notepad)
  const selection = window.getSelection()
  let cursorNode = null
  let cursorOffset = 0

  if (selection.rangeCount) {
    const range = selection.getRangeAt(0)
    cursorNode = range.startContainer
    cursorOffset = range.startOffset
  }

  const walker = document.createTreeWalker(notepad, NodeFilter.SHOW_TEXT, null, false)
  const nodesToProcess = []

  while (walker.nextNode()) {
    const textNode = walker.currentNode
    if (markdownPatterns.some(p => p.detect.test(textNode.textContent))) {
      nodesToProcess.push({ node: textNode, text: textNode.textContent })
    }
  }

  if (nodesToProcess.length === 0) {
    if (tablesConverted) saveCallback()
    return tablesConverted
  }

  let cursorPosition = 'none'
  let cursorInConvertedNode = false

  for (const { node, text } of nodesToProcess) {
    if (cursorNode === node) {
      cursorInConvertedNode = true
      cursorPosition = getMarkdownPositionInText(text, cursorOffset).position
      break
    }
  }

  let converted = tablesConverted
  let lastConvertedElement = null

  for (const { node } of nodesToProcess) {
    const result = convertTextNodeMarkdown(node)
    if (result.converted) {
      converted = true
      lastConvertedElement = result.element
    }
  }

  if (converted) {
    if (!cursorInConvertedNode && cursorNode && cursorNode.parentNode) {
      try {
        const range = document.createRange()
        range.setStart(cursorNode, cursorOffset)
        range.collapse(true)
        selection.removeAllRanges()
        selection.addRange(range)
      } catch (e) {}
    } else if (cursorPosition === 'after' && lastConvertedElement) {
      try {
        const range = document.createRange()
        range.setStartAfter(lastConvertedElement)
        range.collapse(true)
        selection.removeAllRanges()
        selection.addRange(range)
      } catch (e) {}
    }
    saveCallback()
  }

  return converted
}

/**
 * Converts markdown in a text node to a formatted HTML element.
 * Pattern array order handles priority (boldItalic > bold, image > link).
 */
function convertTextNodeMarkdown(textNode) {
  if (!textNode.parentNode) return { converted: false, element: null }

  const text = textNode.textContent
  const parent = textNode.parentNode

  for (const pattern of markdownPatterns) {
    if (blockPatterns.includes(pattern.name) && textNode.parentElement.closest('th, td')) continue
    const match = text.match(pattern.match)
    if (!match) continue

    const element = pattern.convert(match)

    // Block-level patterns replace the entire text node
    if (blockPatterns.includes(pattern.name)) {
      parent.replaceChild(element, textNode)
      return { converted: true, element }
    }

    // Inline patterns: splice in before + element + after
    const before = text.substring(0, match.index)
    const after = text.substring(match.index + match[0].length)
    const fragment = document.createDocumentFragment()
    if (before) fragment.appendChild(document.createTextNode(before))
    fragment.appendChild(element)
    if (after) fragment.appendChild(document.createTextNode(after))
    parent.replaceChild(fragment, textNode)
    return { converted: true, element }
  }

  return { converted: false, element: null }
}

// --- Init ---

function initMarkdown(notepad, saveCallback) {
  let caretPauseTimer = null
  let lastEnterTime = 0
  let lastTableEnterTime = 0

  document.addEventListener("selectionchange", () => {
    if (notepad !== document.activeElement) return

    if (caretPauseTimer) clearTimeout(caretPauseTimer)

    caretPauseTimer = setTimeout(() => {
      if (notepad !== document.activeElement) return
      const selection = window.getSelection()
      if (!selection.rangeCount) return
      const cursor = selection.getRangeAt(0).startContainer
      const container = cursor.nodeType === Node.TEXT_NODE ? cursor.parentElement : cursor
      const source = container.closest('[data-markdown-table]')
      if (source && notepad.contains(source)) {
        isInEditMode = true
        currentEditingType = 'table'
        return
      }
      const sources = notepad.querySelectorAll('[data-markdown-table]')
      if (sources.length) {
        for (const element of sources) element.removeAttribute('data-markdown-table')
        isInEditMode = false
        currentEditingType = null
        justConvertedTimestamp = Date.now()
        convertAllMarkdownInNotepad(notepad, () => {})
        saveCallback()
      }
      const table = getFormattedElementAtCursor(notepad)
      if (table?.tagName === 'TABLE') {
        if (!selection.isCollapsed) return
        isInEditMode = false
        currentEditingType = null
        enterEditMode(table, notepad, saveCallback)
        return
      }
      if (Date.now() - justConvertedTimestamp < 300) return

      const { position, type } = getCursorMarkdownPositionAndType(notepad)

      if (position === 'inside' || position === 'before' || position === 'after') {
        isInEditMode = true
        currentEditingType = type
      } else {
        if (isInEditMode) {
          isInEditMode = false
          currentEditingType = null
          justConvertedTimestamp = Date.now()
          convertAllMarkdownInNotepad(notepad, saveCallback)
          return
        }
        const formattedElement = getFormattedElementAtCursor(notepad)
        if (formattedElement) {
          enterEditMode(formattedElement, notepad, saveCallback)
        }
      }
    }, 150)
  })

  notepad.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") lastTableEnterTime = 0

    // Enter key — convert headings/blockquotes on single Enter, lists on double Enter
    if (e.key === "Enter") {
      const now = Date.now()
      if (now - lastTableEnterTime < 500 && convertTablesInNotepad(notepad)) {
        isInEditMode = false
        currentEditingType = null
        justConvertedTimestamp = now
        convertAllMarkdownInNotepad(notepad, () => {})
        saveCallback()
      }
      lastTableEnterTime = now
      if (!isInEditMode || !currentEditingType) return

      if (enterConvertTypes.includes(currentEditingType)) {
        isInEditMode = false
        currentEditingType = null
        convertAllMarkdownInNotepad(notepad, saveCallback)
        return
      }

      if (doubleEnterConvertTypes.includes(currentEditingType)) {
        const now = Date.now()
        if (now - lastEnterTime < 500) {
          isInEditMode = false
          currentEditingType = null
          convertAllMarkdownInNotepad(notepad, saveCallback)
          lastEnterTime = 0
          return
        }
        lastEnterTime = now
        return
      }
      return
    }

    if (currentEditingType === 'table') return

    // Space — convert inline markdown when cursor is after closing syntax
    if (e.key === " ") {
      const selection = window.getSelection()
      if (!selection.rangeCount) return

      const range = selection.getRangeAt(0)
      if (!range.collapsed) return

      const node = range.startContainer
      const offset = range.startOffset

      // Convert raw markdown on space after closing syntax
      if (node.nodeType === Node.TEXT_NODE && isInEditMode) {
        const { position, type } = getCursorMarkdownPositionAndType(notepad)
        if (position === 'after' && spaceConvertTypes.includes(type)) {
          e.preventDefault()
          isInEditMode = false
          currentEditingType = null
          justConvertedTimestamp = Date.now()
          convertAllMarkdownInNotepad(notepad, saveCallback)

          const newSelection = window.getSelection()
          if (newSelection.rangeCount) {
            const newRange = newSelection.getRangeAt(0)
            const spaceNode = document.createTextNode(" ")
            newRange.insertNode(spaceNode)
            newRange.setStartAfter(spaceNode)
            newRange.collapse(true)
            newSelection.removeAllRanges()
            newSelection.addRange(newRange)
            saveCallback()
          }
          return
        }
      }

      // Escape from already-converted formatted element with space
      const formattedEl = isAtEndOfFormattedElement(node, offset, notepad)
      if (formattedEl) {
        e.preventDefault()
        escapeFormattedElement(formattedEl, selection, true)
        saveCallback()
      }
    }

    // ArrowRight — escape from already-converted formatted element
    if (e.key === "ArrowRight") {
      const selection = window.getSelection()
      if (!selection.rangeCount) return

      const range = selection.getRangeAt(0)
      if (!range.collapsed) return

      const formattedEl = isAtEndOfFormattedElement(range.startContainer, range.startOffset, notepad)
      if (formattedEl) {
        e.preventDefault()
        escapeFormattedElement(formattedEl, selection, false)
      }
    }
  })

  notepad.addEventListener("blur", () => {
    const tablesConverted = !isInEditMode && convertTablesInNotepad(notepad)
    if (!isInEditMode && !tablesConverted) return
    isInEditMode = false
    currentEditingType = null
    const converted = convertAllMarkdownInNotepad(notepad, () => {})
    if (converted || tablesConverted) saveCallback()
  })
}
