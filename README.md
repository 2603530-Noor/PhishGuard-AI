# PhishGuard AI

A phishing and fake-voice (vishing) detector that runs entirely in the browser. It runs three checks, adds their points into one risk score from 0 to 100, and explains every warning sign in plain English.

| Check | Points | File |
|---|---|---|
| Website link and domain-age checker | up to 35 | `js/engine/link-checker.js` |
| Phishing message detector | up to 35 | `js/engine/message-detector.js` |
| Fake voice detector (acoustic clues) | up to 30 | `js/engine/voice-detector.js` |

Score bands: **Safe** 0-29, **Suspicious** 30-65, **Dangerous** 66-100.

## Run it

Double-click `index.html`. There is nothing to install and no server is needed.

## Project structure

```
PhishGuard-AI/
├── index.html                  page layout (sidebar + 8 pages)
├── css/
│   └── style.css               all styling
├── js/
│   ├── engine/                 detection logic (no page code)
│   │   ├── config.js           weights, score bands, audio limits   (load first)
│   │   ├── link-checker.js     link finding, lookalike spelling, domain age
│   │   ├── message-detector.js warning-phrase patterns and scoring
│   │   ├── voice-detector.js   pitch, noise, loudness and pause clues
│   │   ├── risk-scorer.js      adds the three scores, label, advice
│   │   └── demo-audio.js       synthetic demo voices (not real speech)
│   ├── test-cases.js           the 20 sample cases (10 real, 10 scams)
│   └── app.js                  interface: navigation, scans, results, history, audio input, test lab
└── tests/
    └── run-tests.js            command-line test runner
```

The scripts are loaded in order by `index.html`. Every engine file adds its functions to one shared object called `PG`, and `app.js` uses `PG` to do the work.

## Run the tests

```
node tests/run-tests.js
```

This runs all 20 cases and checks the two demo voice clips. The same cases can be run in the app on the **Test lab** page.

## Live domain age

Off by default so demos work without Wi-Fi (the app uses built-in sample data). Turn on **Live domain age lookup** in the sidebar to ask the public RDAP registry (`rdap.org`) instead.

## Limitations

The brand list is small. Voice results are estimates and should never be used to accuse anyone. Scan history lives only until the page is refreshed.
