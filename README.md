# روزنامة

مخطّط شخصي بالعربي: اليوم، الأسبوع، الشهر، السنة، المهام، المشاريع، الأهداف والعادات. بيشتغل بلا إنترنت، وبيتزامن بين الأجهزة بحساب Google.

منشور على https://roznama-planner.web.app

## تشغيل

```
npm install
npm run dev          # على المشروع الحقيقي (الدخول بـ Google ما بيشتغل من localhost)
npm run emulators    # Firebase محلي
npm run dev:account  # التطبيق على Firebase المحلي
npm test
```

## نشر

```
npm run build
npx firebase-tools@16 deploy --only hosting,firestore:rules --project roznama-planner
```

## تطبيق أندرويد

غلاف صغير (Capacitor) بيفتح الموقع المنشور، وبيزيد عليه التذكيرات: بترنّ والتطبيق مسكّر، وبعد إعادة تشغيل الموبايل. يعني كل نشر للموقع بيوصل للموبايل لحاله، وما بينبنى الـ APK من جديد إلا إذا تغيّر شي بـ `android/` أو `capacitor.config.json`.

```
npx cap sync android
cd android
./gradlew :app:assembleRelease   # بدو JDK 21، والناتج app/build/outputs/apk/release/app-release.apk
```

النسخة موقّعة بمفتاح التطوير تبع هالجهاز، وبصمته مسجّلة بمشروع Firebase (بلاها ما بيزبط الدخول بـ Google). بناء من جهاز تاني بدو تسجيل بصمته كمان.

نسخة الـ debug بتفتح `http://localhost:5398` (`npx vite --mode emulator --port 5398 --host 127.0.0.1` مع `adb reverse` للبورتات 5398 و9199 و8185)، وعليها بيمشوا فحوص `RemindersTest`.

شو بيرنّ وإيمتا محسوب بـ `src/lib/remind.ts`. الموبايل بيحفظ القائمة وبيرنّ منها (`Reminders.java`)، وكل ربع ساعة بيقرا من الحساب يلي انكتب على جهاز تاني (`RefreshWorker.java`).

React، Vite، Zustand، Firebase. المزامنة بـ `src/lib/sync.ts` و`src/cloud.ts`، والألوان بأول `src/styles/base.css`.
