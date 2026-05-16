import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        bean: {
          coffee: '#3b2415',
          wax: '#e8c97a',
          blue: '#3b6db8',
          chili: '#b1342a',
          stink: '#7a5535',
          green: '#5fa14c',
          soy: '#cfa54e',
          blackeyed: '#2d2620',
          red: '#a8302b',
          garden: '#c08a3e',
          cocoa: '#5a3220',
        },
      },
    },
  },
  plugins: [],
};

export default config;
