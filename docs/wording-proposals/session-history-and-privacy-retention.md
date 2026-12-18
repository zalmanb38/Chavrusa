# Wording proposal: session history screen and Privacy Policy section 5

STATUS: **PROPOSED, NOT APPROVED. Nothing below is in the site.** Per AGENTS.md, nothing is implemented until Zalman approves the exact wording for every locale. Hebrew, French and Spanish are drafted by Claude and should be read by a person who is fluent before approval.

What the wording describes is already true in production (migrations 0066-0068, applied 2026-12-17). The self-delete button stays off regardless, so publishing the policy text does not change what the site does today.

## A. Privacy Policy, section 5 "Data Retention" (replaces the single paragraph; adds a list)

### English
We retain your account and profile information for as long as your account is active. If you delete your account, we delete your profile information straight away, and in any case within 30 days. A few records are kept, with as little personal information as possible:

- If you studied with another member, that member keeps an entry with the date and time of each confirmed past session or weekly study time. It contains no name, contact details, notes or messages, and nothing that identifies you.
- Safety reports and contact-form messages are kept for 90 days after we resolve them, and for longer only while a report is still being investigated, where the law requires it, or to protect someone's safety. Once your account is deleted, your name is kept on a report only as a label, and your name and email address are removed from your contact messages as soon as they are handled.
- If a report is about a conversation, we keep a copy of that conversation's messages with the report. Only administrators can see it, and it is deleted together with the report.

### עברית
אנו שומרים את פרטי החשבון והפרופיל שלכם כל עוד החשבון פעיל. אם תמחקו את החשבון, נמחק את פרטי הפרופיל שלכם מיד, ובכל מקרה בתוך 30 יום. מעט רשומות נשמרות, עם כמה שפחות מידע אישי:

- אם למדתם עם חבר או חברה אחרים, הם שומרים רשומה עם התאריך והשעה של כל מפגש עבר שאושר או זמן לימוד שבועי. הרשומה אינה כוללת שם, פרטי קשר, הערות או הודעות, ושום דבר שמזהה אתכם.
- דיווחי בטיחות והודעות מטופס יצירת הקשר נשמרים 90 יום לאחר שטיפלנו בהם, ולתקופה ארוכה יותר רק כל עוד דיווח עדיין נבדק, כאשר החוק מחייב זאת, או כדי להגן על בטיחותו של אדם. לאחר מחיקת החשבון, שמכם נשמר בדיווח רק כתווית, ושמכם וכתובת הדוא"ל שלכם מוסרים מהודעות יצירת הקשר ברגע שטופלו.
- אם דיווח נוגע לשיחה, אנו שומרים עותק של הודעות השיחה יחד עם הדיווח. רק מנהלים יכולים לראות אותו, והוא נמחק יחד עם הדיווח.

### Français
Nous conservons les informations de votre compte et de votre profil tant que votre compte est actif. Si vous supprimez votre compte, nous supprimons les informations de votre profil immédiatement, et dans tous les cas sous 30 jours. Quelques éléments sont conservés, avec le moins de données personnelles possible :

- Si vous avez étudié avec un autre membre, celui-ci conserve une entrée indiquant la date et l'heure de chaque séance passée confirmée ou de chaque moment d'étude hebdomadaire. Elle ne contient ni nom, ni coordonnées, ni notes, ni messages, ni rien qui vous identifie.
- Les signalements de sécurité et les messages du formulaire de contact sont conservés 90 jours après leur traitement, et plus longtemps seulement tant qu'un signalement est en cours d'examen, lorsque la loi l'exige ou pour protéger la sécurité d'une personne. Une fois votre compte supprimé, votre nom n'est conservé sur un signalement que comme simple étiquette, et votre nom et votre adresse e-mail sont retirés de vos messages de contact dès qu'ils sont traités.
- Si un signalement concerne une conversation, nous conservons une copie des messages de cette conversation avec le signalement. Seuls les administrateurs peuvent la consulter, et elle est supprimée en même temps que le signalement.

### Español
Conservamos la información de tu cuenta y tu perfil mientras tu cuenta esté activa. Si eliminas tu cuenta, borramos la información de tu perfil de inmediato y, en cualquier caso, en un plazo de 30 días. Se conservan algunos registros, con la menor cantidad posible de información personal:

- Si estudiaste con otro miembro, esa persona conserva una entrada con la fecha y la hora de cada sesión pasada confirmada o de cada horario de estudio semanal. No contiene nombre, datos de contacto, notas ni mensajes, ni nada que te identifique.
- Los reportes de seguridad y los mensajes del formulario de contacto se conservan 90 días después de que los resolvemos, y más tiempo solo mientras un reporte siga en investigación, cuando la ley lo exija o para proteger la seguridad de alguien. Una vez eliminada tu cuenta, tu nombre se conserva en un reporte solo como etiqueta, y tu nombre y tu correo se quitan de tus mensajes de contacto en cuanto se atienden.
- Si un reporte trata sobre una conversación, conservamos una copia de los mensajes de esa conversación junto con el reporte. Solo los administradores pueden verla, y se elimina junto con el reporte.

## B. Session history screen (new; reached from the profile area)

Key | English | עברית
---|---|---
title | Your study history | היסטוריית הלימוד שלכם
intro | Dates and times of sessions you studied with members who have since left Chavrusa Link. Only the date and time are kept. | תאריכים ושעות של מפגשים שלמדתם עם חברים שעזבו מאז את Chavrusa Link. נשמרים רק התאריך והשעה.
empty | Nothing here yet. | אין כאן עדיין כלום.
session | Study session | מפגש לימוד
recurring | Weekly study time, from {start} to {end} | זמן לימוד שבועי, מ-{start} עד {end}

Key | Français | Español
---|---|---
title | Votre historique d'étude | Tu historial de estudio
intro | Dates et heures des séances que vous avez faites avec des membres qui ont depuis quitté Chavrusa Link. Seules la date et l'heure sont conservées. | Fechas y horas de las sesiones que estudiaste con miembros que desde entonces dejaron Chavrusa Link. Solo se conservan la fecha y la hora.
empty | Rien ici pour le moment. | Todavía no hay nada aquí.
session | Séance d'étude | Sesión de estudio
recurring | Moment d'étude hebdomadaire, du {start} au {end} | Horario de estudio semanal, del {start} al {end}

Notes for the reviewer
- The screen lists only entries created when a study partner left. Sessions with members who are still here are shown where they already appear, so most members will see "Nothing here yet."
- Entries show a date and time and no name, by design: the database stores none.
- Admin-only text (the evidence section on the Admin reports page) is not proposed here; it needs a short English heading only and will be proposed with the admin change.

## C. Decisions that need Zalman, not wording
1. The administrators' action log keeps a name label for an account that was removed ("account_deleted" entries). Keep it (audit trail) and say so in section 5, or blank the label on deletion. Not covered by the text above.
2. The proposed text says "immediately, and in any case within 30 days." The site deletes at once, so the original 30-day ceiling is kept only as an outer limit.
