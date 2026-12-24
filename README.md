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

React، Vite، Zustand، Firebase. المزامنة بـ `src/lib/sync.ts` و`src/cloud.ts`، والألوان بأول `src/styles/base.css`.
