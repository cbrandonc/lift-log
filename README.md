# Lift Log

A private workout tracker for iPhone that you add to your Home Screen. All data is stored on the phone in local storage. There are no accounts and no server.

- **170 exercises** with muscle diagrams and form cues, filterable by body part
- **Train**: start from a routine or an empty workout, log weight × reps, see what you did last time, rest timer with an alert
- **History**: past workouts with duration, volume and PR badges; save any workout as a routine
- **Progress**: body weight log and chart; charts per exercise for estimated 1RM, top weight and volume
- **Food**: daily calories and macros against goals, quick add for recent foods, 7-day average
- **Coach**: built-in, offline answers on training, nutrition and recovery; personal answers from your own logs (what to do today, PRs, progress, protein and calorie targets); exercise guides with form cues, mistakes, alternatives and links to form videos
- **Smart answers (optional, free)**: paste a free Google Gemini API key (aistudio.google.com/apikey) in Settings and the Coach answers anything with Gemini + Google Search, personalized with your training data. The key stays on the phone and is never put in backup files. Without a key or offline, the built-in Coach answers.
- **Muscle map**: front/back body diagram on every exercise guide; a live “Muscles this workout” map as you add exercises; a recovery map on the Train tab that fades each muscle from red (needs rest) to green (ready), with a blue outline on muscles to prioritize
- **Settings**: lb/kg, rest time, nutrition goals, manage exercises, **export/import a backup file**

## Install
1. Host these files on any static HTTPS host, e.g. GitHub Pages.
2. Open the URL in Safari on your iPhone → Share → **Add to Home Screen**.
3. Always open it from the Home Screen icon. It works offline after the first load.

Back up now and then (Settings → Export backup → Save to Files). Deleting the Home Screen app deletes its data.

## Screenshots
![Workout](screenshots/screenshot-workout.png) ![Progress](screenshots/screenshot-progress.png) ![Food](screenshots/screenshot-food.png) ![Coach](screenshots/screenshot-coach.png) ![Muscles](screenshots/screenshot-muscles.png) ![Recovery](screenshots/screenshot-recovery.png)
