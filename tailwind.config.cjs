/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './www/index.html',
    './www/**/*.html',
    './www/**/*.js'
  ],
  safelist: [
    'text-green-400',
    'text-amber-300',
    'text-rose-400'
  ],
  theme: {
    extend: {}
  },
  plugins: []
};
