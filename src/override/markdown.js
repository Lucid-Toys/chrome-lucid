// Markdown support for Lucid Notepad
// Handles inline markdown conversion for headings and links

// Markdown patterns
const markdownPatterns = {
  heading: /^(#{1,6})\s+(.+)$/,
  link: /\[([^\]]+)\]\(([^)]+)\)/g,
}

// Track edit mode state
let isInEditMode = false
let justConvertedTimestamp = 0

// Escape HTML for use in attributes
function escapeHtml(text) {
  const div = document.createElement('div')
  div.textContent = text
  return div.innerHTML.replace(/"/g, '&quot;')
}

// Convert markdown heading to HTML
function convertHeading(text) {
  const match = text.match(markdownPatterns.heading)
  if (match) {
    const level = match[1].length
    const content = match[2]
    const escapedMarkdown = escapeHtml(text)
    return `<h${level} data-markdown="${escapedMarkdown}">${convertLinksInHeading(content)}</h${level}>`
  }
  return null
}

// Convert markdown links to HTML within text (for headings)
function convertLinksInHeading(text) {
  return text.replace(markdownPatterns.link, (match, linkText, url) => {
    const escapedMarkdown = escapeHtml(match)
    return `<a href="${url}" target="_blank" rel="noopener" data-markdown="${escapedMarkdown}">${linkText}</a>`
  })
}

// Convert markdown links to HTML within text (standalone links)
function convertLinks(text) {
  return text.replace(markdownPatterns.link, (match, linkText, url) => {
    const escapedMarkdown = escapeHtml(match)
    return `<a href="${url}" target="_blank" rel="noopener" data-markdown="${escapedMarkdown}">${linkText}</a>`
  })
}

// Reconstruct markdown from a formatted element
function getMarkdownFromElement(element) {
  if (!element) return null
  const tagName = element.tagName?.toLowerCase()
  
  if (tagName === 'a') {
    const text = element.textContent
    const url = element.getAttribute('href')
    if (text && url) {
      return `[${text}](${url})`
    }
  }
  
  const headingMatch = tagName?.match(/^h([1-6])$/)
  if (headingMatch) {
    const level = parseInt(headingMatch[1])
    const text = element.textContent
    if (text) {
      return '#'.repeat(level) + ' ' + text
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
  const tagName = element.tagName?.toLowerCase()
  
  if (tagName === 'a' && element.getAttribute('href')) {
    return true
  }
  
  if (/^h[1-6]$/.test(tagName)) {
    return true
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
    if (isFormattedElement(parent)) {
      return parent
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
    let newOffset = cursorOffset
    
    if (markdown.startsWith('[')) {
      newOffset = Math.min(cursorOffset + 1, markdown.indexOf(']'))
    } else if (markdown.match(/^#{1,6}\s/)) {
      const prefixLength = markdown.match(/^#{1,6}\s/)[0].length
      newOffset = prefixLength + cursorOffset
    }
    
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
  
  const linkRegex = /\[[^\]]*\]\([^)]*\)/g
  let match
  while ((match = linkRegex.exec(text)) !== null) {
    const start = match.index
    const end = match.index + match[0].length
    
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
  
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1
  const lineText = text.substring(lineStart)
  const headingMatch = lineText.match(/^(#{1,6}\s+.*)$/)
  if (headingMatch) {
    const headingEnd = lineStart + headingMatch[1].length
    if (offset > lineStart && offset < headingEnd) {
      return 'inside'
    }
    if (offset === lineStart) {
      return 'before'
    }
    if (offset >= headingEnd) {
      return 'after'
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
    
    if (/\[[^\]]+\]\([^)]+\)/.test(text)) {
      nodesToProcess.push({ node: textNode, text: text })
    } else if (/(?:^|\n)#{1,6}\s+.+/.test(text)) {
      nodesToProcess.push({ node: textNode, text: text })
    }
  }
  
  if (nodesToProcess.length === 0) return false
  
  let cursorPosition = 'none'
  let cursorInConvertedNode = false
  
  for (const { node, text } of nodesToProcess) {
    if (cursorNode === node) {
      cursorInConvertedNode = true
      
      const linkMatch = text.match(/\[([^\]]+)\]\(([^)]+)\)/)
      const headingMatch = text.match(/^(#{1,6})\s+(.+)$/)
      
      if (linkMatch) {
        const start = linkMatch.index
        const end = linkMatch.index + linkMatch[0].length
        
        if (cursorOffset <= start) {
          cursorPosition = 'before'
        } else if (cursorOffset >= end) {
          cursorPosition = 'after'
        } else {
          cursorPosition = 'inside'
        }
      } else if (headingMatch) {
        cursorPosition = 'inside'
        if (cursorOffset >= text.length) {
          cursorPosition = 'after'
        }
      }
      break
    }
  }
  
  let converted = false
  let lastConvertedElement = null
  
  for (const { node } of nodesToProcess) {
    const result = convertTextNodeMarkdownWithRef(node)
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

// Convert markdown in a text node and return the created element
function convertTextNodeMarkdownWithRef(textNode) {
  if (!textNode.parentNode) return { converted: false, element: null }
  
  const text = textNode.textContent
  
  const linkMatch = text.match(/\[([^\]]+)\]\(([^)]+)\)/)
  if (linkMatch) {
    const before = text.substring(0, linkMatch.index)
    const after = text.substring(linkMatch.index + linkMatch[0].length)
    
    const fragment = document.createDocumentFragment()
    if (before) fragment.appendChild(document.createTextNode(before))
    
    const link = document.createElement('a')
    link.href = linkMatch[2]
    link.target = '_blank'
    link.rel = 'noopener'
    link.textContent = linkMatch[1]
    fragment.appendChild(link)
    
    if (after) fragment.appendChild(document.createTextNode(after))
    
    textNode.parentNode.replaceChild(fragment, textNode)
    return { converted: true, element: link }
  }
  
  const headingMatch = text.match(/^(#{1,6})\s+(.+)$/)
  if (headingMatch) {
    const level = headingMatch[1].length
    const content = headingMatch[2]
    
    const heading = document.createElement('h' + level)
    heading.textContent = content
    
    textNode.parentNode.replaceChild(heading, textNode)
    return { converted: true, element: heading }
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
        if (isInEditMode) {
          isInEditMode = false
          justConvertedTimestamp = Date.now()
          convertAllMarkdownInNotepad(notepad, saveCallback)
          return
        }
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
