// L U  C   I    D
// Daniel Eden wrote this code
// He also happened to write this ode
// To focus, clarity, rest, and joy
// Which, I hope, you find in this toy

// Check if we're running in a Chrome extension context
const isExtension = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync

// Define global funcs
function updateStore(storeKey, data) {
  if (isExtension) {
    let obj = {}
    obj[storeKey] = JSON.stringify(data)
    chrome.storage.sync.set(obj)
  } else {
    // Fallback to localStorage for local development
    localStorage.setItem(storeKey, JSON.stringify(data))
  }
}

function readStore(storeKey, cb) {
  if (isExtension) {
    chrome.storage.sync.get(storeKey, (result) => {
      let d = null

      if (result[storeKey]) d = JSON.parse(result[storeKey])

      // Make sure we got an object back, run callback
      if (typeof d === "object") cb(d)
    })
  } else {
    // Fallback to localStorage for local development
    let d = null
    const stored = localStorage.getItem(storeKey)
    if (stored) {
      try {
        d = JSON.parse(stored)
      } catch (e) {
        d = null
      }
    }
    if (typeof d === "object") cb(d)
  }
}

// Set up constants
const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
]

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

const key = "rhugtkeldibnridrlerlgcrrdvneevit"

// Set up the store for our data
// We want to track the notepad's contents and whether or not the human's current
// location is in darkness.
let defaultData = {
  notepadContent: "",
}

// >= v0.0.3 uses an object to store notepad content
// >= v1.1.2 uses chrome sync to store notepad content
// provide a fallback for older versions
readStore(key, (d) => {
  let data

  // Check if we got data from the chrome sync storage, if so, no fallback is needed
  if (d) {
    data = d
  } else {
    // Get the local storage
    local = localStorage.getItem(key)

    // Check if we got local storage data
    if (local) {
      // Try parsing the local storage data as JSON.
      // If it succeeds, we had an object in local storage
      try {
        data = JSON.parse(local)
        updateStore(key, local)
      } catch (e) {
        // If it fails to parse, we had the notepad content in local storage
        data = defaultData
        data.notepadContent = localStorage.getItem(key)
        updateStore(key, data)
      }

      // Delete the local storage
      localStorage.removeItem(key)
    }

    // If we couldn't get data from anywhere, set to default data
    if (!data) {
      data = defaultData
    }
  }

  start(data)
})

function listenerUpdate() {
  readStore(key, (d) => {
    const notepad = document.querySelector(".notepad")
    if (notepad !== document.activeElement) {
      notepad.innerHTML = d.notepadContent || ''
    }
  })
}

// Save notepad content to storage
function saveNotepadContent(notepad, data) {
  let obj = Object.assign(data, {
    notepadContent: notepad.innerHTML,
  })
  updateStore(key, obj)
}

function start(data) {
  // Greet the human
  let now = new Date()
  let timeString = now.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  })
  let broadTime =
    now.getHours() < 12
      ? "morning"
      : now.getHours() > 17
      ? "evening"
      : "afternoon"

  let g = document.querySelector(".greeting")
  g.innerHTML = `Good ${broadTime}. It is ${timeString}.`

  // Set up the notepad
  let notepad = document.querySelector(".notepad")
  notepad.innerHTML = data["notepadContent"] || ''

  // Handle input for saving content
  notepad.addEventListener("input", (e) => {
    if (notepad !== document.activeElement || !windowIsActive) return
    saveNotepadContent(notepad, data)
  })

  // Initialize markdown support
  initMarkdown(notepad, () => saveNotepadContent(notepad, data))

  // Allow updating content between tabs
  let windowIsActive = true

  let storeListener = setInterval(listenerUpdate, 1000)

  window.onfocus = function () {
    windowIsActive = true
  }

  window.onblur = function () {
    windowIsActive = false
    if (storeListener) {
      clearInterval(storeListener)
    }
    storeListener = setInterval(listenerUpdate, 1000)
  }

  notepad.addEventListener("blur", (e) => {
    if (storeListener) {
      clearInterval(storeListener)
    }
    storeListener = setInterval(listenerUpdate, 1000)
  })

  notepad.addEventListener("focus", (e) => {
    if (storeListener) {
      clearInterval(storeListener)
    }
  })

  window.addEventListener("mousewheel", scrollCapture)

  function scrollCapture(e) {
    if (e.target !== notepad) notepad.scrollTop += e.deltaY
  }
}
