const notepad = document.querySelector('.notepad')
const results = document.querySelector('#results')
let failures = 0
let saves = 0
const tests = []

initMarkdown(notepad, () => saves++)

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function test(name, run) {
  tests.push({ name, run })
}

async function runTests() {
  for (const { name, run } of tests) {
    notepad.blur()
    notepad.replaceChildren()
    isInEditMode = false
    currentEditingType = null
    justConvertedTimestamp = 0
    saves = 0
    window.getSelection().removeAllRanges()
    notepad.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }))
    try {
      await run()
      results.textContent += 'PASS: ' + name + '\n'
    } catch (error) {
      failures++
      results.textContent += 'FAIL: ' + name + ': ' + error.message + '\n'
    }
  }
  document.documentElement.dataset.failures = failures
}

test('Pipe tables render semantic headers, body cells, and column alignment', () => {
  notepad.textContent = '| Name | Count | Status |\n| :--- | ---: | :---: |\n| Lucid | 2 | Ready |'
  assert(convertAllMarkdownInNotepad(notepad, () => saves++), 'The table was not converted')
  const table = notepad.querySelector('table')
  assert(table?.tHead.rows[0].cells.length === 3, 'Headers are missing')
  assert(table.tHead.rows[0].cells[0].scope === 'col', 'Headers need column scope')
  assert(table.tBodies[0].rows[0].cells[0].textContent === 'Lucid', 'Body content changed')
  assert(table.rows[0].cells[0].style.textAlign === 'left', 'Left alignment was lost')
  assert(table.rows[1].cells[1].style.textAlign === 'right', 'Right alignment was lost')
  assert(table.rows[1].cells[2].style.textAlign === 'center', 'Center alignment was lost')
  assert(saves === 1, 'Conversion was not saved once')
})

test('Tables convert across editor blocks without consuming surrounding notes', () => {
  notepad.innerHTML = '<div>Before</div><div>Name | Count</div><div>--- | ---</div>' +
    '<div>Lucid | 2</div><div><br></div><div>After</div>'
  convertAllMarkdownInNotepad(notepad, () => {})
  assert(notepad.querySelectorAll('table').length === 1, 'Editor rows were not combined')
  assert(notepad.firstElementChild.textContent === 'Before', 'The preceding note changed')
  assert(notepad.lastElementChild.textContent === 'After', 'The following note changed')
  assert(notepad.querySelector('td').textContent === 'Lucid', 'A row was lost')
})

test('Escaped pipes, empty cells, uneven rows, and literal HTML survive conversion', () => {
  notepad.textContent = '| Label | Value |\n| --- | --- |\n| A\\|B | <img src=x> |\n| Short |\n| | 2 | Extra |'
  convertAllMarkdownInNotepad(notepad, () => {})
  const rows = notepad.querySelector('tbody').rows
  assert(rows[0].cells[0].textContent === 'A|B', 'An escaped pipe split the cell')
  assert(rows[0].cells[1].textContent === '<img src=x>', 'Literal HTML changed')
  assert(!notepad.querySelector('img'), 'HTML was interpreted')
  assert(rows[1].cells.length === 2 && rows[1].cells[1].textContent === '', 'Missing cells were not padded')
  assert(rows[2].cells.length === 2 && rows[2].cells[0].textContent === '', 'Extra or empty cells changed the shape')
})

test('Invalid table delimiters and mismatched headers remain plain text', () => {
  for (const source of [
    'Name | Count\n-- | ---\nLucid | 2',
    'Name | Count\n---\nLucid | 2',
    'Name | Count\n--- | --- | ---\nLucid | 2',
    'A | B\nnot | a delimiter\nC | D',
    'Heading\n---'
  ]) {
    notepad.textContent = source
    convertAllMarkdownInNotepad(notepad, () => {})
    assert(!notepad.querySelector('table'), 'Invalid syntax became a table')
    assert(notepad.textContent === source, 'Invalid syntax was modified')
  }
})

test('Inline formatting in cells and existing Markdown still render', () => {
  notepad.textContent = '| **Name** | Value |\n| --- | --- |\n| *Lucid* | `two` |'
  convertAllMarkdownInNotepad(notepad, () => {})
  assert(notepad.querySelector('th strong')?.textContent === 'Name', 'Bold header was lost')
  assert(notepad.querySelector('td em')?.textContent === 'Lucid', 'Italic cell was lost')
  assert(notepad.querySelector('td code')?.textContent === 'two', 'Code cell was lost')
  notepad.innerHTML = '<div># Heading</div><div>> Quote</div><div>- Item</div><div>**Bold**</div>'
  convertAllMarkdownInNotepad(notepad, () => {})
  assert(notepad.querySelector('h1')?.textContent === 'Heading', 'Headings regressed')
  assert(notepad.querySelector('blockquote')?.textContent === 'Quote', 'Quotes regressed')
  assert(notepad.querySelector('li')?.textContent === 'Item', 'Lists regressed')
  assert(notepad.querySelector('strong')?.textContent === 'Bold', 'Inline formatting regressed')
})

test('Blur converts tables even without inline Markdown edit mode', () => {
  notepad.textContent = '| Name |\n| --- |\n| Lucid |'
  notepad.dispatchEvent(new FocusEvent('blur'))
  assert(notepad.querySelector('table'), 'Blur did not convert the table')
  assert(saves === 1, 'The rendered table was not saved')
})

test('Double Enter converts a table and leaves the caret outside it', () => {
  notepad.innerHTML = '<div>| Name |</div><div>| --- |</div><div>| Lucid |</div><div><br></div>'
  const selection = window.getSelection()
  selection.collapse(notepad.lastElementChild, 0)
  notepad.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  notepad.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  assert(notepad.querySelector('table'), 'Double Enter did not convert the table')
  assert(!notepad.querySelector('table').contains(selection.anchorNode), 'The caret is trapped in the table')
})

test('Rendered tables persist and do not reconvert cell text', () => {
  notepad.textContent = '| Name |\n| --- |\n| Lucid |'
  convertAllMarkdownInNotepad(notepad, () => {})
  const stored = notepad.innerHTML
  notepad.innerHTML = stored
  const cell = notepad.querySelector('td')
  assert(cell, 'The saved table could not be restored')
  cell.textContent = '# Still a cell'
  convertAllMarkdownInNotepad(notepad, () => {})
  assert(!cell.querySelector('h1'), 'A cell became a block element')
  assert(cell.textContent === '# Still a cell', 'An edited cell changed')
  assert(!convertAllMarkdownInNotepad(notepad, () => {}), 'The saved table was converted again')
})

test('Multiple tables and line-break-based rows convert independently', () => {
  notepad.innerHTML = '| A |<br>| --- |<br>| B |<br><br>| C |<br>| --- |<br>| D |'
  convertAllMarkdownInNotepad(notepad, () => {})
  assert(notepad.querySelectorAll('table').length === 2, 'Multiple tables were not preserved')
  assert([...notepad.querySelectorAll('td')].map(cell => cell.textContent).join(',') === 'B,D', 'Table contents changed')
})

test('A table at the end of the notepad leaves an editable line after it', () => {
  notepad.textContent = '| Name |\n| --- |\n| Lucid |'
  convertAllMarkdownInNotepad(notepad, () => {})
  const table = notepad.querySelector('table')
  assert(table?.nextElementSibling?.matches('div'), 'There is no editable line after the table')
  assert(table.nextElementSibling.querySelector('br'), 'The empty line cannot hold the caret')
})

test('Table conversion preserves text before and after a table in one text node', () => {
  notepad.textContent = 'Before\n| Name |\n| --- |\n| Lucid |\nAfter'
  convertAllMarkdownInNotepad(notepad, () => {})
  const table = notepad.querySelector('table')
  assert(table?.previousSibling.textContent === 'Before\n', 'Preceding text was consumed')
  assert(table.nextSibling.textContent === '\nAfter', 'Following text was consumed')
})

test('Existing formatted blocks separate table syntax instead of disappearing', () => {
  notepad.innerHTML = 'Name | Count<h1>Keep this heading</h1>--- | ---'
  convertAllMarkdownInNotepad(notepad, () => {})
  assert(!notepad.querySelector('table'), 'A table consumed an intervening block')
  assert(notepad.querySelector('h1')?.textContent === 'Keep this heading', 'An existing block was deleted')
})

test('Formatting applied before table conversion is preserved in cells', () => {
  notepad.innerHTML = '<div>| <strong>Name</strong> |</div><div>| --- |</div><div>| Lucid |</div>'
  convertAllMarkdownInNotepad(notepad, () => {})
  assert(notepad.querySelector('th strong')?.textContent === 'Name', 'Existing formatting was lost')
})

test('Blur without a table preserves existing non-edit-mode behavior', () => {
  notepad.textContent = '**Not in edit mode**'
  notepad.dispatchEvent(new FocusEvent('blur'))
  assert(!notepad.querySelector('strong'), 'Unrelated inline conversion behavior changed')
  assert(saves === 0, 'Unchanged content was saved')
})

test('Table headers and cells use the regular paragraph text size', () => {
  notepad.textContent = '| Name |\n| --- |\n| Lucid |'
  convertAllMarkdownInNotepad(notepad, () => {})
  const paragraph = document.createElement('p')
  paragraph.textContent = 'Regular paragraph'
  notepad.appendChild(paragraph)
  const size = getComputedStyle(paragraph).fontSize
  for (const element of notepad.querySelectorAll('table, th, td')) {
    assert(getComputedStyle(element).fontSize === size, 'Table text does not match paragraph text')
  }
})

test('Typing between Enter presses does not prematurely convert a table', () => {
  notepad.textContent = '| Name |\n| --- |'
  notepad.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
  notepad.dispatchEvent(new KeyboardEvent('keydown', { key: 'L' }))
  notepad.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
  assert(!notepad.querySelector('table'), 'Typing a new row triggered double-Enter conversion')
})

test('Tables serialize alignment, inline formatting, and escaped cell content back to Markdown', () => {
  const source = '| **Name** | Count | Status |\n| :--- | ---: | :---: |\n| A\\|B | `two` | *Ready* |'
  notepad.textContent = source
  convertAllMarkdownInNotepad(notepad, () => {})
  assert(getMarkdownFromElement(notepad.querySelector('table')) === source, 'Table Markdown changed')
})

test('Entering a table preserves the caret within the corresponding Markdown cell', () => {
  const source = '| Name | Count |\n| --- | ---: |\n| Lucid | 2 |'
  notepad.textContent = source
  convertAllMarkdownInNotepad(notepad, () => {})
  const table = notepad.querySelector('table')
  window.getSelection().collapse(table.querySelector('td').firstChild, 2)
  saves = 0
  enterEditMode(table, notepad, () => saves++)
  assert(!notepad.querySelector('table'), 'The table did not revert')
  const text = window.getSelection().anchorNode
  assert(text.textContent === source, 'Table syntax or alignment was lost')
  assert(window.getSelection().anchorOffset === source.indexOf('Lucid') + 2, 'The caret moved to a different cell')
  assert(currentEditingType === 'table' && isInEditMode, 'Table editing mode was not entered')
  assert(saves === 1, 'The editable Markdown was not saved')
})

test('Entering formatted text in a table targets the entire table instead of one inline element', () => {
  notepad.textContent = '| Name |\n| --- |\n| **Lucid** |'
  convertAllMarkdownInNotepad(notepad, () => {})
  const table = notepad.querySelector('table')
  window.getSelection().collapse(table.querySelector('strong').firstChild, 3)
  assert(getFormattedElementAtCursor(notepad) === table, 'Inline formatting took priority over the table')
  enterEditMode(table, notepad, () => {})
  const selection = window.getSelection()
  assert(selection.anchorOffset === selection.anchorNode.textContent.indexOf('Lucid') + 3, 'Inline syntax shifted the caret')
})

test('The selection listener reverts tables and keeps raw Markdown editable until the caret leaves', async () => {
  notepad.textContent = '| Name |\n| --- |\n| Lucid |'
  convertAllMarkdownInNotepad(notepad, () => {})
  notepad.focus()
  window.getSelection().collapse(notepad.querySelector('td').firstChild, 2)
  document.dispatchEvent(new Event('selectionchange'))
  await new Promise(resolve => setTimeout(resolve, 200))
  assert(!notepad.querySelector('table'), 'Moving the caret into the table did not revert it')
  const source = window.getSelection().anchorNode
  const offset = source.textContent.indexOf('Lucid') + 2
  source.textContent = source.textContent.replace('Lucid', 'LuciMD')
  window.getSelection().collapse(source, offset)
  document.dispatchEvent(new Event('selectionchange'))
  await new Promise(resolve => setTimeout(resolve, 200))
  assert(!notepad.querySelector('table'), 'The table rendered while its Markdown was still being edited')
  assert(window.getSelection().anchorNode === source, 'The caret left the editable Markdown')
  window.getSelection().collapse(notepad.lastElementChild, 0)
  document.dispatchEvent(new Event('selectionchange'))
  await new Promise(resolve => setTimeout(resolve, 200))
  assert(notepad.querySelector('td')?.textContent === 'LuciMD', 'Leaving the Markdown did not render the edited table')
})

test('Blur renders edited table Markdown without losing empty cells or escapes', () => {
  notepad.textContent = '| Name | Empty |\n| --- | --- |\n| A\\\\B\\|C | |'
  convertAllMarkdownInNotepad(notepad, () => {})
  const table = notepad.querySelector('table')
  window.getSelection().collapse(table.querySelector('td').firstChild, 2)
  enterEditMode(table, notepad, () => {})
  assert(!notepad.querySelector('table'), 'The table did not enter Markdown editing mode')
  notepad.dispatchEvent(new FocusEvent('blur'))
  const row = notepad.querySelector('tbody').rows[0]
  assert(row.cells[0].textContent === 'A\\B|C', 'Escaped content changed during editing')
  assert(row.cells[1].textContent === '', 'An empty cell was lost')
})

test('Entering an empty cell places the caret in that cell in the Markdown source', () => {
  const source = '| Name | Empty |\n| --- | --- |\n| Lucid |  |'
  notepad.textContent = source
  convertAllMarkdownInNotepad(notepad, () => {})
  const table = notepad.querySelector('table')
  window.getSelection().collapse(table.tBodies[0].rows[0].cells[1], 0)
  enterEditMode(table, notepad, () => {})
  assert(window.getSelection().anchorOffset === source.lastIndexOf(' |'), 'The caret did not enter the empty cell')
})

test('Spaces inside table source do not trigger inline conversion or interrupt editing', () => {
  notepad.textContent = '| Name |\n| --- |\n| **Lucid** |'
  convertAllMarkdownInNotepad(notepad, () => {})
  const table = notepad.querySelector('table')
  window.getSelection().collapse(table.querySelector('strong').firstChild, 5)
  enterEditMode(table, notepad, () => {})
  const source = window.getSelection().anchorNode
  window.getSelection().collapse(source, source.textContent.indexOf('** |') + 2)
  const event = new KeyboardEvent('keydown', { key: ' ', cancelable: true })
  notepad.dispatchEvent(event)
  assert(!event.defaultPrevented, 'Typing a space was intercepted')
  assert(!notepad.querySelector('table, strong'), 'Table source converted while it was being edited')
})

runTests()
