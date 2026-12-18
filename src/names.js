import { rgbToOklab } from './color.js'

const list = [
  ['Black', '#111111'], ['Charcoal', '#36454F'], ['Graphite', '#4B4E53'], ['Slate', '#6D7B8D'], ['Grey', '#8E8E8E'],
  ['Silver', '#C0C0C0'], ['Mist', '#DDE3E6'], ['White', '#F7F7F5'], ['Ivory', '#FFFFF0'], ['Cream', '#F3E9D2'],
  ['Sand', '#D8C3A0'], ['Beige', '#E3D2B4'], ['Tan', '#C8A27A'], ['Camel', '#C19A6B'], ['Caramel', '#B8763E'],
  ['Brown', '#6B4428'], ['Chocolate', '#4A2C1A'], ['Espresso', '#2E1D14'], ['Rust', '#B5502A'], ['Terracotta', '#C8664B'],
  ['Brick', '#9C3B2C'], ['Burgundy', '#6D1A2A'], ['Wine', '#5A1F2E'], ['Red', '#D62E2E'], ['Crimson', '#B5172F'],
  ['Coral', '#F26D5B'], ['Salmon', '#F4A08B'], ['Peach', '#F9C3A0'], ['Apricot', '#F5A55C'], ['Orange', '#F07F1E'],
  ['Amber', '#F2B02B'], ['Mustard', '#D4A017'], ['Gold', '#CFAF4A'], ['Yellow', '#F6D743'], ['Lemon', '#F3EB7A'],
  ['Butter', '#F5E6A8'], ['Olive', '#6B6B2E'], ['Moss', '#5F6F3A'], ['Khaki', '#A89F6B'], ['Sage', '#9CAF88'],
  ['Mint', '#A8DDC2'], ['Lime', '#9BC53D'], ['Grass', '#4F9A3A'], ['Green', '#2E8B4E'], ['Forest', '#234D32'],
  ['Emerald', '#1F8A5B'], ['Teal', '#1F7A7A'], ['Turquoise', '#36B5B0'], ['Aqua', '#7FD4DE'], ['Sky', '#8EC5E8'],
  ['Powder blue', '#B9D7EA'], ['Denim', '#3C5A80'], ['Cobalt', '#2541B2'], ['Royal blue', '#2D4FD6'], ['Blue', '#2F6BD8'],
  ['Navy', '#1B2845'], ['Midnight', '#141A33'], ['Indigo', '#3B2F8F'], ['Periwinkle', '#8C93E0'], ['Lavender', '#B9A7E0'],
  ['Lilac', '#C8A2C8'], ['Violet', '#6A3FA0'], ['Plum', '#6B2E5F'], ['Mauve', '#A8798F'], ['Magenta', '#C2337A'],
  ['Fuchsia', '#D63AAF'], ['Hot pink', '#EC4F96'], ['Pink', '#F2A6C1'], ['Blush', '#E8B4B8'], ['Rose', '#D46A7E'],
  ['Dusty rose', '#C08A8B'],
].map(([name, h]) => {
  const n = parseInt(h.slice(1), 16)
  return { name, lab: rgbToOklab(n >> 16, (n >> 8) & 255, n & 255) }
})

export function nameOf(lab) {
  let best = list[0], bd = Infinity
  for (const c of list) {
    const d = (lab[0] - c.lab[0]) ** 2 + (lab[1] - c.lab[1]) ** 2 + (lab[2] - c.lab[2]) ** 2
    if (d < bd) { bd = d; best = c }
  }
  return best.name
}
