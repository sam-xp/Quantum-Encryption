/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        quantum: {
          primary: '#3b82f6',
          secondary: '#8b5cf6',
          accent: '#ec4899',
          dark: '#1e1b4b',
          danger: '#ef4444',
        }
      },
      backgroundImage: {
        'quantum-gradient': 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
        'quantum-mesh': 'radial-gradient(at 40% 20%, hsla(228,94%,67%,0.3) 0px, transparent 50%), radial-gradient(at 80% 0%, hsla(189,85%,60%,0.2) 0px, transparent 50%)',
      }
    },
  },
  plugins: [],
}
