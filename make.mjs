// Draws the pictures of README.md: node make.mjs (needs GITHUB_TOKEN to read the contribution calendar)
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { BLACK, BLUE, CYAN, GREEN, GREY, HEAT, RED, Screen, WHITE, YELLOW, gif, pixels, png } from './screen.mjs'

const USER = 'danbog1999', OUT = fileURLToPath(new URL('screen/', import.meta.url)), W = 56, H = 18

const answer = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { authorization: `bearer ${process.env.GITHUB_TOKEN}`, 'user-agent': USER },
  body: JSON.stringify({ query: `{ user(login: "${USER}") { contributionsCollection { contributionCalendar { weeks { contributionDays { date contributionCount contributionLevel } } } } } }` }),
})
const calendar = (await answer.json()).data.user.contributionsCollection.contributionCalendar
const today = new Date().toLocaleDateString('sv', { timeZone: 'Europe/Belgrade' }) // 2026-12-25
const days = calendar.weeks.flatMap((w) => w.contributionDays).filter((d) => d.date < today).slice(-5) // today is not over yet
const name = (date, how) => new Date(date + 'T12:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', ...how })

// The weather is made of contributions: a day off is sunshine.
const SKY = [
  [50, 'STORM', YELLOW, ['  ▄▄██▄  ', '▄███████▄', '▀▀▀▀▀▀▀▀▀', '   ▞ ▞   ', '  ▞ ▞    ']],
  [10, 'RAIN', CYAN, ['  ▄▄██▄  ', '▄███████▄', '▀▀▀▀▀▀▀▀▀', ' │ │ │ │ ', '  │ │ │  ']],
  [1, 'CLOUDY', WHITE, ['         ', '  ▄▄██▄  ', '▄███████▄', '▀▀▀▀▀▀▀▀▀', '         ']],
  [0, 'SUNNY', YELLOW, ['  \\ │ /  ', '   ▄█▄   ', '─ █████ ─', '   ▀█▀   ', '  / │ \\  ']],
]
const sky = (n) => SKY.find(([from]) => n >= from)

function page(number, draw) {
  const s = new Screen(W, H)
  draw(s)
  header(s, number)
  return s
}
function title(s, word, about) {
  s.fill(1, 5, BLUE)
  s.big(1, 2, word, CYAN, 2, 1, 1)
  s.text(6, 2, about, YELLOW)
}
function header(s, number, colour = WHITE) {
  s.fill(0, 1, BLACK)
  s.text(0, 1, `P${number}`, colour)
  s.text(0, 7, 'DANFAX', YELLOW)
  s.right(0, name(today, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', ''))
}

const pages = [
  [100, page(100, (s) => {
    s.fill(1, 8, BLUE)
    s.big(1, 3, 'DANILO', CYAN, 3, 2, 1)
    s.text(10, 2, 'Breaking stuff in Belgrade.', WHITE)
    ;[[200, 'Weather', 'storms of contributions', CYAN], [300, 'The year', 'every day of it', GREEN], [400, 'On air', 'what I am making', RED]].forEach(([n, title, about, colour], i) => {
      s.text(12 + i, 2, String(n), YELLOW)
      s.text(12 + i, 7, title, colour)
      s.text(12 + i, 17, about, GREY)
    })
    s.text(16, 1, ' NEWS ', BLACK, CYAN)
    s.text(16, 9, 'VIBEFAX is out. Type /p100 in Claude Code.', YELLOW)
  })],
  [200, page(200, (s) => {
    title(s, 'WEATHER', 'Made of my contributions. A day off is sunshine.')
    days.forEach(({ date, contributionCount: n }, i) => {
      const [, word, colour, lines] = sky(n), col = 1 + i * 11, cloud = word !== 'SUNNY'
      s.center(8, col, 10, name(date, { weekday: 'long' }), WHITE)
      lines.forEach((line, r) => s.text(10 + r, col, line, cloud && r < 3 || word === 'CLOUDY' ? WHITE : colour))
      s.center(15, col, 10, word, colour)
      s.center(16, col, 10, String(n), GREY)
    })
  })],
  [300, page(300, (s) => {
    title(s, 'THE YEAR', 'My contributions, one square a day.')
    const weeks = calendar.weeks.slice(-53)
    weeks.forEach(({ contributionDays }, i) => {
      const first = contributionDays.find((d) => d.date.endsWith('-01'))
      if (first && i < 51) s.text(8, 2 + i, name(first.date, { month: 'short' }).slice(0, 3), GREY)
      for (const { date, contributionLevel } of contributionDays) {
        const level = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'].indexOf(contributionLevel)
        s.put(9 + new Date(date).getUTCDay(), 2 + i, '■', HEAT[level])
      }
    })
  })],
  [400, page(400, (s) => {
    title(s, 'ON AIR', 'Open source I work on.')
    s.text(9, 2, 'VIBEFAX', RED)
    s.text(9, 12, 'Your Claude Code sessions on teletext.')
    s.text(10, 12, 'In the terminal, or on a TV.', GREY)
    s.text(12, 2, 'NIWA', GREEN)
    s.text(12, 12, 'Your whole Mac from one Luau script.')
    s.text(13, 12, 'My part: CI, releases, landing page.', GREY)
    s.text(16, 2, 'Press red or green.', YELLOW)
  })],
]

// As on the old sets: the page number runs until the page is found, then the page comes in from the top.
let frames = []
const add = (s, delay) => frames.push({ ...pixels(s), delay })
pages.forEach(([number, now], i) => {
  const [from, old] = pages.at(i - 1), turn = new Screen(W, H)
  turn.cells = [...old.cells]
  for (const part of [0.27, 0.58, 0.83]) { header(turn, Math.round(from + part * (number - from)), GREEN); add(turn, 9) }
  for (const rows of [1, 7, 12]) { turn.cells = now.cells.map((c, n) => n < rows * W ? c : old.cells[n]); add(turn, 7) }
  add(now, 550)
})
mkdirSync(OUT, { recursive: true })
frames = [...frames.slice(6), ...frames.slice(0, 6)] // start on a whole page 100: that is what a paused picture shows
gif(OUT + 'danfax.gif', frames)
pages.forEach(([number, s]) => png(OUT + `p${number}.png`, pixels(s)))

for (const [file, label, colour] of [['red', 'VIBEFAX', RED], ['green', 'NIWA', GREEN], ['yellow', 'REPOS', YELLOW], ['cyan', 'STARS', CYAN]]) {
  const s = new Screen(W / 4, 1)
  s.fill(0, 1, colour)
  s.center(0, 0, W / 4, label, BLACK)
  png(OUT + file + '.png', pixels(s, { pad: 8 }))
}
