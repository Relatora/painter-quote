// Script for resize.html. Kept in a file of its own: Vite cannot serve an inline module
// script from an HTML page outside the app entry on Windows.
import { prepareImage } from '/src/client/lib/image.ts'

const log = document.getElementById('log')
const note = (text, isError = false) => {
  const li = document.createElement('li')
  li.textContent = text
  if (isError) li.className = 'error'
  log.append(li)
}

document.getElementById('files').addEventListener('change', async (event) => {
  for (const file of event.target.files) {
    try {
      const { blob, width, height } = await prepareImage(file)
      const name = file.name.replace(/\.[^.]+$/, '') + '.jpg'
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = name
      link.click()
      // Revoking at once can cancel the download before it starts.
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
      note(`${name}: ${width} x ${height}, ${Math.round(blob.size / 1024)} KB`)
    } catch (e) {
      note(`${file.name}: ${e.message}`, true)
    }
  }
})
