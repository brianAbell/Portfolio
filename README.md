# Brian Bell's portfolio

The code for [brianbe11.com](https://www.brianbe11.com/).

The page tells my story with thousands of dots that rearrange into a new picture for each chapter as you scroll. My name is made of one dot for every day since I started computer science at Virginia Tech in 2019.

I built it with Claude, Anthropic's AI. I chose the design and content and tested it as it took shape, and Claude wrote the code.

## What's here

- `index.html`: the page's text and styles
- `story.js`: the scroll story and the dots, drawn with WebGL, with a plain canvas as the fallback
- `demos.js`: the three working demos, which run entirely in your browser
- `icon.svg` and `preview.png`: the tab icon and the link-sharing picture

There's no build step. Open `index.html` in a browser to run it.
