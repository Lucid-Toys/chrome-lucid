// Markdown support for Lucid Notepad
// Handles inline markdown conversion for various content types

// Track edit mode state
let isInEditMode = false
let justConvertedTimestamp = 0

// Escape HTML for use in attributes
function escapeHtml(text) {
  const div = document.createElement('div')
  div.textContent = text
  return div.innerHTML.replace(/"/g, '&quot;')
}

// All patterns for detection and conversion (order matters!)
const markdownPatterns = [
  // Block-level patterns (must be at start of line/text)
  {
    name: 'heading',
    detect: /^#{1,6}\s+.+$/,
    match: /^(#{1,6})\s+(.+)$/,
    convert: (match) => {
      const level = match[1].length
      const heading = document.createElement('h' + level)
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
  // BUGGY: UnOrdered lists need revisions still buggy when adding new bullets
  {
    name: 'unorderedList',
    detect: /^[\*\-]\s+.+$/,
    match: /^([\*\-])\s+(.+)$/,
    convert: (match) => {
      const li = document.createElement('li')
      li.textContent = match[2]
      li.dataset.marker = match[1]
      return li
    },
    toMarkdown: (el) => (el.dataset.marker || '*') + ' ' + el.textContent,
    isElement: (el) => el.tagName === 'LI' && !el.dataset.ordered,
    prefixLength: () => 2
  },
  // BUGGY: Ordered lists need revisions still buggy when adding new bullets
  {
    name: 'orderedList',
    detect: /^\d+\.\s+.+$/,
    match: /^(\d+)\.\s+(.+)$/,
    convert: (match) => {
      const li = document.createElement('li')
      li.textContent = match[2]
      li.dataset.ordered = 'true'
      li.dataset.number = match[1]
      return li
    },
    toMarkdown: (el) => (el.dataset.number || '1') + '. ' + el.textContent,
    isElement: (el) => el.tagName === 'LI' && el.dataset.ordered === 'true',
    prefixLength: (md) => md.match(/^\d+\.\s/)?.[0].length || 3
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
    detect: /\[[^\]]+\]\([^)]+\)/,
    match: /\[([^\]]+)\]\(([^)]+)\)/,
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
    detect: /\*\*\*[^*]+\*\*\*/,
    match: /\*\*\*([^*]+)\*\*\*/,
    convert: (match) => {
      const strong = document.createElement('strong')
      const em = document.createElement('em')
      em.textContent = match[1]
      strong.appendChild(em)
      return strong
    },
    toMarkdown: (el) => {
      // Check if it's strong > em or em > strong
      if (el.tagName === 'STRONG' && el.firstChild?.tagName === 'EM') {
        return `***${el.textContent}***`
      }
      if (el.tagName === 'EM' && el.firstChild?.tagName === 'STRONG') {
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
    detect: /\*\*[^*]+\*\*/,
    match: /\*\*([^*]+)\*\*/,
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
  },
  {
    name: 'italic',
    detect: /\*[^*]+\*/,
    match: /\*([^*]+)\*/,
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
]

// Block-level pattern names
const blockPatterns = ['heading', 'blockquote', 'unorderedList', 'orderedList']

// Check if text contains any markdown pattern
function hasMarkdownPattern(text) {
  for (const pattern of markdownPatterns) {
    if (pattern.detect.test(text)) return true
  }
  return false
}

// Find which pattern matches the text and where cursor is relative to it
function findMarkdownMatch(text) {
  for (const pattern of markdownPatterns) {
    const match = text.match(pattern.match)
    if (match) {
      return { pattern, match }
    }
  }
  return null
}

// Reconstruct markdown from a formatted element
function getMarkdownFromElement(element) {
  if (!element) return null
  
  for (const pattern of markdownPatterns) {
    if (pattern.isElement(element)) {
      return pattern.toMarkdown(element)
    }
  }
  return null
}

// Convert a formatted element back to its markdown string
function revertToMarkdown(element) {
  const markdown = getMarkdownFromElement(element)
  if (!markdown) return false
  
  const textNode = document.createTextNode(markdown)
  element.parentNode.replaceChild(textNode, element)
  
  return textNode
}

// Check if an element is a formatted markdown element
function isFormattedElement(element) {
  if (!element || element.nodeType !== Node.ELEMENT_NODE) return false
  
  for (const pattern of markdownPatterns) {
    if (pattern.isElement(element)) return true
  }
  return false
}

// Find the formatted element at or near the cursor position
function getFormattedElementAtCursor(notepad) {
  const selection = window.getSelection()
  if (!selection.rangeCount) return null
  
  const range = selection.getRangeAt(0)
  let node = range.startContainer
  const offset = range.startOffset
  
  if (node.nodeType === Node.TEXT_NODE) {
    const parent = node.parentElement
    if (parent && parent !== notepad && isFormattedElement(parent)) {
      return parent
    }
    // Check grandparent for nested elements like strong > em
    const grandparent = parent?.parentElement
    if (grandparent && grandparent !== notepad && isFormattedElement(grandparent)) {
      return grandparent
    }
    node = parent
  }
  
  while (node && node !== notepad && node !== document.body) {
    if (isFormattedElement(node)) {
      return node
    }
    node = node.parentElement
  }
  
  if (range.startContainer.nodeType === Node.TEXT_NODE) {
    const textNode = range.startContainer
    const prevSibling = textNode.previousSibling
    
    if (offset === 0 && isFormattedElement(prevSibling)) {
      return prevSibling
    }
  }
  
  if (range.startContainer === notepad) {
    const childBeforeOffset = notepad.childNodes[offset - 1]
    
    if (isFormattedElement(childBeforeOffset)) {
      return childBeforeOffset
    }
  }
  
  return null
}

// Get pattern's prefix length for cursor positioning
function getPatternPrefixLength(markdown) {
  for (const pattern of markdownPatterns) {
    if (pattern.detect.test(markdown)) {
      return pattern.prefixLength(markdown)
    }
  }
  return 0
}

// Enter edit mode - revert element to markdown
function enterEditMode(element, notepad, saveCallback) {
  if (!element) return
  if (isInEditMode) return
  
  const selection = window.getSelection()
  let cursorOffset = 0
  if (selection.rangeCount) {
    const range = selection.getRangeAt(0)
    if (element.contains(range.startContainer) || element === range.startContainer) {
      cursorOffset = range.startOffset
      if (range.startContainer !== element && range.startContainer.nodeType === Node.TEXT_NODE) {
        cursorOffset = range.startOffset
      }
    }
  }
  
  const textNode = revertToMarkdown(element)
  if (textNode) {
    isInEditMode = true
    
    const markdown = textNode.textContent
    const prefixLength = getPatternPrefixLength(markdown)
    let newOffset = prefixLength + cursorOffset
    
    newOffset = Math.max(0, Math.min(newOffset, textNode.textContent.length))
    
    const range = document.createRange()
    range.setStart(textNode, newOffset)
    range.collapse(true)
    selection.removeAllRanges()
    selection.addRange(range)
    saveCallback()
  }
}

// Check cursor position relative to markdown syntax
function getCursorMarkdownPosition(notepad) {
  const selection = window.getSelection()
  if (!selection.rangeCount) return 'none'
  
  const range = selection.getRangeAt(0)
  const node = range.startContainer
  
  if (node.nodeType !== Node.TEXT_NODE) return 'none'
  
  const text = node.textContent
  const offset = range.startOffset
  
  // PRIORITY 1: Check for boldItalic (***) FIRST
  const boldItalicRegex = /\*\*\*[^*]+\*\*\*/g
  let boldItalicMatch
  while ((boldItalicMatch = boldItalicRegex.exec(text)) !== null) {
    const start = boldItalicMatch.index
    const end = boldItalicMatch.index + boldItalicMatch[0].length
    
    if (offset > start && offset < end) {
      return 'inside'
    }
    if (offset === start) {
      return 'before'
    }
    if (offset === end) {
      return 'after'
    }
  }
  
  // PRIORITY 2: Check for image (![]) before link
  const imageRegex = /!\[[^\]]*\]\([^)]+\)/g
  let imageMatch
  while ((imageMatch = imageRegex.exec(text)) !== null) {
    const start = imageMatch.index
    const end = imageMatch.index + imageMatch[0].length
    
    if (offset > start && offset < end) {
      return 'inside'
    }
    if (offset === start) {
      return 'before'
    }
    if (offset === end) {
      return 'after'
    }
  }
  
  // Check other patterns
  for (const pattern of markdownPatterns) {
    // Skip patterns we already checked explicitly
    if (pattern.name === 'boldItalic' || pattern.name === 'image') {
      continue
    }
    
    const regex = new RegExp(pattern.match.source, 'g')
    let match
    while ((match = regex.exec(text)) !== null) {
      const start = match.index
      const end = match.index + match[0].length
      
      // Skip link matches that are actually images (preceded by !)
      if (pattern.name === 'link') {
        const charBefore = start > 0 ? text[start - 1] : ''
        if (charBefore === '!') {
          continue
        }
      }
      
      // Skip bold/italic matches that are actually boldItalic
      if (pattern.name === 'bold' || pattern.name === 'italic') {
        const charBefore = start > 0 ? text[start - 1] : ''
        const charAfter = end < text.length ? text[end] : ''
        if (charBefore === '*' || charAfter === '*') {
          continue
        }
      }
      
      if (offset > start && offset < end) {
        return 'inside'
      }
      if (offset === start) {
        return 'before'
      }
      if (offset === end) {
        return 'after'
      }
    }
  }
  
  return 'none'
}

// Convert all unconverted markdown in text nodes to formatted HTML
function convertAllMarkdownInNotepad(notepad, saveCallback) {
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
    const text = textNode.textContent
    
    if (hasMarkdownPattern(text)) {
      nodesToProcess.push({ node: textNode, text: text })
    }
  }
  
  if (nodesToProcess.length === 0) return false
  
  let cursorPosition = 'none'
  let cursorInConvertedNode = false
  
  for (const { node, text } of nodesToProcess) {
    if (cursorNode === node) {
      cursorInConvertedNode = true
      cursorPosition = determineCursorPosition(text, cursorOffset)
      break
    }
  }
  
  let converted = false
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
      } catch (e) {
        // Node might have been removed
      }
    } else if (cursorPosition === 'after' && lastConvertedElement) {
      try {
        const range = document.createRange()
        range.setStartAfter(lastConvertedElement)
        range.collapse(true)
        selection.removeAllRanges()
        selection.addRange(range)
      } catch (e) {
        // Ignore errors
      }
    }
    
    saveCallback()
  }
  
  return converted
}

// Determine cursor position relative to markdown in text
function determineCursorPosition(text, cursorOffset) {
  // PRIORITY 1: Check for boldItalic (***) FIRST
  const boldItalicMatch = text.match(/\*\*\*[^*]+\*\*\*/)
  if (boldItalicMatch) {
    const start = boldItalicMatch.index
    const end = boldItalicMatch.index + boldItalicMatch[0].length
    if (cursorOffset <= start) return 'before'
    if (cursorOffset >= end) return 'after'
    return 'inside'
  }
  
  // PRIORITY 2: Check for image (![]) before link
  const imageMatch = text.match(/!\[[^\]]*\]\([^)]+\)/)
  if (imageMatch) {
    const start = imageMatch.index
    const end = imageMatch.index + imageMatch[0].length
    if (cursorOffset <= start) return 'before'
    if (cursorOffset >= end) return 'after'
    return 'inside'
  }
  
  // Check other patterns
  for (const pattern of markdownPatterns) {
    // Skip patterns we already checked explicitly
    if (pattern.name === 'boldItalic' || pattern.name === 'image') {
      continue
    }
    
    const match = text.match(pattern.match)
    if (match) {
      const start = match.index
      const end = match.index + match[0].length
      
      // Skip link matches that are actually images (preceded by !)
      if (pattern.name === 'link') {
        const charBefore = start > 0 ? text[start - 1] : ''
        if (charBefore === '!') {
          continue
        }
      }
      
      // Skip bold/italic matches that are actually boldItalic
      if (pattern.name === 'bold' || pattern.name === 'italic') {
        const charBefore = start > 0 ? text[start - 1] : ''
        const charAfter = end < text.length ? text[end] : ''
        if (charBefore === '*' || charAfter === '*') {
          continue
        }
      }
      
      if (cursorOffset <= start) return 'before'
      if (cursorOffset >= end) return 'after'
      return 'inside'
    }
  }
  return 'none'
}

// Convert markdown in a text node
function convertTextNodeMarkdown(textNode) {
  if (!textNode.parentNode) return { converted: false, element: null }
  
  const text = textNode.textContent
  
  // Helper to convert and replace
  function doConvert(pattern, match) {
    // Block-level patterns replace the entire text node
    if (blockPatterns.includes(pattern.name)) {
      const element = pattern.convert(match)
      textNode.parentNode.replaceChild(element, textNode)
      return { converted: true, element }
    }
    
    // Inline patterns preserve surrounding text
    const before = text.substring(0, match.index)
    const after = text.substring(match.index + match[0].length)
    
    const fragment = document.createDocumentFragment()
    if (before) fragment.appendChild(document.createTextNode(before))
    
    const element = pattern.convert(match)
    fragment.appendChild(element)
    
    if (after) fragment.appendChild(document.createTextNode(after))
    
    textNode.parentNode.replaceChild(fragment, textNode)
    return { converted: true, element }
  }
  
  // PRIORITY 1: Check for boldItalic (***) FIRST - use simple regex without lookbehind
  const boldItalicPattern = markdownPatterns.find(p => p.name === 'boldItalic')
  const boldItalicMatch = text.match(/\*\*\*([^*]+)\*\*\*/)
  if (boldItalicMatch && boldItalicPattern) {
    return doConvert(boldItalicPattern, boldItalicMatch)
  }
  
  // PRIORITY 2: Check for image (![]) before link ([])
  const imagePattern = markdownPatterns.find(p => p.name === 'image')
  const imageMatch = text.match(/!\[([^\]]*)\]\(([^)]+)\)/)
  if (imageMatch && imagePattern) {
    return doConvert(imagePattern, imageMatch)
  }
  
  // Now check other patterns in order
  for (const pattern of markdownPatterns) {
    // Skip patterns we already checked explicitly
    if (pattern.name === 'boldItalic' || pattern.name === 'image') {
      continue
    }
    
    const match = text.match(pattern.match)
    if (match) {
      // For link, ensure we're not matching an image pattern
      if (pattern.name === 'link') {
        const idx = match.index
        const charBefore = idx > 0 ? text[idx - 1] : ''
        if (charBefore === '!') {
          continue
        }
      }
      
      // For bold, ensure we're not matching inside a boldItalic pattern
      if (pattern.name === 'bold') {
        const idx = match.index
        const endIdx = idx + match[0].length
        const charBefore = idx > 0 ? text[idx - 1] : ''
        const charAfter = endIdx < text.length ? text[endIdx] : ''
        if (charBefore === '*' || charAfter === '*') {
          continue
        }
      }
      
      // For italic, ensure we're not matching inside bold or boldItalic pattern
      if (pattern.name === 'italic') {
        const idx = match.index
        const endIdx = idx + match[0].length
        const charBefore = idx > 0 ? text[idx - 1] : ''
        const charAfter = endIdx < text.length ? text[endIdx] : ''
        if (charBefore === '*' || charAfter === '*') {
          continue
        }
      }
      
      return doConvert(pattern, match)
    }
  }
  
  return { converted: false, element: null }
}

// Initialize markdown handling for a notepad element
function initMarkdown(notepad, saveCallback) {
  let caretPauseTimer = null
  
  // Listen for cursor movement
  document.addEventListener("selectionchange", () => {
    if (notepad !== document.activeElement) return
    
    if (caretPauseTimer) {
      clearTimeout(caretPauseTimer)
    }
    
    caretPauseTimer = setTimeout(() => {
      if (Date.now() - justConvertedTimestamp < 300) {
        return
      }
      
      const markdownPosition = getCursorMarkdownPosition(notepad)
      
      if (markdownPosition === 'inside' || markdownPosition === 'before') {
        isInEditMode = true
      } else if (markdownPosition === 'after') {
        // Convert when cursor moves past markdown (both edit mode and fresh typing)
        isInEditMode = false
        justConvertedTimestamp = Date.now()
        convertAllMarkdownInNotepad(notepad, saveCallback)
        return
      } else {
        if (isInEditMode) {
          isInEditMode = false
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
  
  // Handle Enter key
  notepad.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      isInEditMode = false
      convertAllMarkdownInNotepad(notepad, saveCallback)
    }
  })
  
  // Handle blur
  notepad.addEventListener("blur", () => {
    if (isInEditMode) {
      isInEditMode = false
      convertAllMarkdownInNotepad(notepad, saveCallback)
    }
  })
}
