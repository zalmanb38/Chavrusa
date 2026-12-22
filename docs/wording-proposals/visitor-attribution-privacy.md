# Approved wording: Advertising & Referrals (Privacy Policy and admin page)

STATUS: **APPROVED by Zalman, 2026-12-22, all four languages, privacy wording and admin labels.** In the branch word for word (a test compares them). It is published when the branch is merged, before measuring is switched on. The policy's "Last updated" date is set to 22 December 2026; correct it if the merge is on another day.

## A. Privacy Policy, section 1: new paragraph after "Usage information"

### English
**Advertising and referrals.** We keep aggregate monthly totals of visits through our advertisements and of completed registrations by source. The totals contain no names, and we do not record which member came from which advertisement. We do not use cookies for this. Instead, your browser remembers which advertisement you opened, in that tab only and for no more than 24 hours. If you register by email, your browser also keeps the source for up to 24 hours, so that your registration can be counted when you open the confirmation link. That note is erased once your registration is counted. Any note that has passed its 24 hours is no longer used, and is erased the next time you open a page on our site. To avoid counting a registration twice, we record that the account was counted, but not its source. We delete that record once the account is more than 8 days old, the next time our totals are updated.

### עברית
**פרסום והפניות.** אנו שומרים סיכומים חודשיים מצטברים בלבד: כמה ביקורים הגיעו דרך המודעות שלנו, וכמה הרשמות הושלמו מכל מקור. אין בסיכומים שמות, ואיננו רושמים דרך איזו מודעה הגיע כל חבר. איננו משתמשים לשם כך בעוגיות. במקום זאת, הדפדפן שלכם זוכר איזו מודעה פתחתם, רק באותה לשונית ולא יותר מ־24 שעות. אם נרשמתם באימייל, הדפדפן שומר גם את המקור עד 24 שעות, כדי שנוכל לספור את ההרשמה כשתפתחו את קישור האישור. המידע הזה נמחק מהדפדפן ברגע שההרשמה נספרה. מידע שעברו עליו 24 שעות אינו בשימוש עוד, ונמחק בפעם הבאה שתפתחו דף באתר. כדי שלא נספור את אותה הרשמה פעמיים, אנו רושמים שהחשבון נספר, אך לא מאיזה מקור הגיע. הרישום הזה נמחק לאחר שעברו יותר מ־8 ימים מפתיחת החשבון, בעדכון הבא של הסיכומים.

### Français
**Publicité et provenance.** Nous conservons uniquement des totaux mensuels agrégés : le nombre de visites issues de nos annonces et le nombre d'inscriptions terminées par provenance. Ces totaux ne contiennent aucun nom, et nous n'enregistrons pas de quelle annonce vient chaque membre. Nous n'utilisons pas de cookies pour cela. Votre navigateur retient simplement l'annonce que vous avez ouverte, dans cet onglet seulement et pendant 24 heures au maximum. Si vous vous inscrivez par e-mail, il conserve aussi la provenance pendant 24 heures au maximum, afin que votre inscription puisse être comptée lorsque vous ouvrez le lien de confirmation. Cette information est effacée dès que votre inscription est comptée. Passé 24 heures, elle n'est plus utilisée et elle est effacée la prochaine fois que vous ouvrez une page de notre site. Pour ne pas compter deux fois une inscription, nous notons que le compte a été compté, sans indiquer sa provenance. Nous supprimons cette note lorsque le compte a plus de 8 jours, à la mise à jour suivante de nos totaux.

### Español
**Publicidad y procedencia.** Solo conservamos totales mensuales agregados: cuántas visitas llegan desde nuestros anuncios y cuántos registros se completan según su procedencia. Estos totales no contienen nombres, y no registramos desde qué anuncio llegó cada miembro. No usamos cookies para esto. Tu navegador simplemente recuerda qué anuncio abriste, solo en esa pestaña y durante un máximo de 24 horas. Si te registras por correo electrónico, también guarda la procedencia durante un máximo de 24 horas, para que podamos contar tu registro cuando abras el enlace de confirmación. Ese dato se borra en cuanto se cuenta tu registro. Pasadas las 24 horas, deja de usarse y se borra la próxima vez que abras una página de nuestro sitio. Para no contar un registro dos veces, anotamos que la cuenta ya se contó, sin indicar su procedencia. Eliminamos esa anotación cuando la cuenta tiene más de 8 días, la siguiente vez que se actualizan nuestros totales.

## B. Privacy Policy: the "We do not sell" sentence

Today it ends "we do not use your data for advertising". Counting registrations by source measures our advertising, so the sentence should say exactly what is and is not done.

| | Replace the sentence with |
|---|---|
| English | We do not sell your personal information, and we do not use it to target advertising. We measure our own advertisements only through the aggregate totals described in section 1. |
| עברית | איננו מוכרים את המידע האישי שלכם, ואיננו משתמשים בו כדי להתאים לכם פרסומות. את המודעות שלנו אנו מודדים רק באמצעות הסיכומים המצטברים המתוארים בסעיף 1. |
| Français | Nous ne vendons pas vos données personnelles et nous ne les utilisons pas pour cibler la publicité. Nous mesurons nos propres annonces uniquement au moyen des totaux agrégés décrits à la section 1. |
| Español | No vendemos tu información personal ni la usamos para dirigir publicidad. Medimos nuestros propios anuncios únicamente mediante los totales agregados descritos en la sección 1. |

## C. Admin page labels (seen only by administrators)

In the branch, in `messages/*.json` under `Admin`. The page stays hidden until measuring is switched on. Outlets keep their own names in every language: WhatsApp, COLlive, 5 Towns Jewish Times, and so on.

| English | עברית | Français | Español |
|---|---|---|---|
| Advertising & Referrals | פרסום והפניות | Publicité et provenance | Publicidad y procedencia |
| Aggregate monthly totals of visits, not people. A month appears once it has ended, and figures are rounded down to a multiple of five. Registrations are left out of any month in which they could reveal where a member came from. | סיכומים חודשיים מצטברים של ביקורים, לא של אנשים. כל חודש מוצג לאחר שהסתיים, והמספרים מעוגלים כלפי מטה לכפולה של חמש. הרשמות אינן מוצגות בחודש שבו הן עלולות לגלות מהיכן הגיע חבר מסוים. | Totaux mensuels agrégés de visites, et non de personnes. Un mois apparaît une fois terminé, et les chiffres sont arrondis au multiple de cinq inférieur. Les inscriptions ne figurent pas pour un mois où elles pourraient révéler la provenance d’un membre. | Totales mensuales agregados de visitas, no de personas. Cada mes aparece cuando ha terminado, y las cifras se redondean hacia abajo a un múltiplo de cinco. Los registros se omiten en los meses en que podrían revelar de dónde llegó un miembro. |
| Period | תקופה | Période | Período |
| All time | כל הזמן | Depuis le début | Desde el inicio |
| Visits | ביקורים | Visites | Visitas |
| Completed registrations | הרשמות שהושלמו | Inscriptions terminées | Registros completados |
| Most visits from | המקור עם הכי הרבה ביקורים | Principale provenance des visites | Origen con más visitas |
| Visits by source | ביקורים לפי מקור | Visites par provenance | Visitas por origen |
| Completed registrations by source | הרשמות שהושלמו לפי מקור | Inscriptions terminées par provenance | Registros completados por origen |
| Visits by advertisement | ביקורים לפי מודעה | Visites par annonce | Visitas por anuncio |
| Under 5 | פחות מ־5 | Moins de 5 | Menos de 5 |
| {from} to {to} | {from} עד {to} | {from} à {to} | {from} a {to} |
| At least {count} | לפחות {count} | Au moins {count} | Al menos {count} |
| Too few to show | מעט מכדי להציג | Trop peu pour être affiché | Muy pocos para mostrar |
| Not shown | לא מוצג | Non affiché | No se muestra |
| Not shown for this period, because the figures could reveal where a member came from. | לא מוצג לתקופה זו, כי המספרים עלולים לגלות מהיכן הגיע חבר מסוים. | Non affiché pour cette période, car les chiffres pourraient révéler la provenance d’un membre. | No se muestra para este período, porque las cifras podrían revelar de dónde llegó un miembro. |
| No advertising link | ללא קישור פרסומי | Sans lien publicitaire | Sin enlace publicitario |
| Other | אחר | Autre | Otro |
| There is no finished month to show yet. Totals appear at the start of the following month. | אין עדיין חודש שהסתיים. הסיכומים מופיעים בתחילת החודש הבא. | Aucun mois terminé à afficher pour l’instant. Les totaux apparaissent au début du mois suivant. | Todavía no hay ningún mes terminado que mostrar. Los totales aparecen al comienzo del mes siguiente. |
| The totals couldn't be loaded. | לא הצלחנו לטעון את הסיכומים. | Les totaux n’ont pas pu être chargés. | No pudimos cargar los totales. |
| {count, plural, =1 {1 visit was not counted} other {# visits were not counted}} because too many arrived at once. | {count, plural, =1 {ביקור אחד לא נספר} other {# ביקורים לא נספרו}} כי הגיעו יותר מדי ביקורים בבת אחת. | {count, plural, =1 {1 visite n’a pas été comptée} other {# visites n’ont pas été comptées}}, car trop de visites sont arrivées en même temps. | {count, plural, =1 {1 visita no se contó} other {# visitas no se contaron}} porque llegaron demasiadas a la vez. |
| Flyer | פלייר | Prospectus | Volante |
| Bulletin | עלון | Bulletin | Boletín |
| Magazine | מגזין | Magazine | Revista |
| Outreach | פנייה ישירה | Prise de contact | Contacto directo |
| Email | אימייל | E-mail | Correo electrónico |
| Magazine, full page | מגזין, עמוד מלא | Magazine, pleine page | Revista, página completa |
| Magazine, half page, horizontal | מגזין, חצי עמוד לרוחב | Magazine, demi-page horizontale | Revista, media página horizontal |
| Magazine, half page, vertical | מגזין, חצי עמוד לאורך | Magazine, demi-page verticale | Revista, media página vertical |
| Magazine, quarter page | מגזין, רבע עמוד | Magazine, quart de page | Revista, cuarto de página |
| Newspaper, full page | עיתון, עמוד מלא | Journal, pleine page | Periódico, página completa |
| Newspaper, half page, horizontal | עיתון, חצי עמוד לרוחב | Journal, demi-page horizontale | Periódico, media página horizontal |
| Newspaper, half page, vertical | עיתון, חצי עמוד לאורך | Journal, demi-page verticale | Periódico, media página vertical |
| Flyer, US Letter | פלייר, גודל Letter | Prospectus, format Letter | Volante, tamaño carta |
| Flyer, A4 | פלייר, גודל A4 | Prospectus, A4 | Volante, A4 |
| Bulletin notice | מודעה בעלון | Annonce de bulletin | Aviso de boletín |
| Social post, landscape | פוסט לרוחב | Publication, paysage | Publicación, horizontal |
| Social post, portrait | פוסט לאורך | Publication, portrait | Publicación, vertical |
| Social post, square | פוסט ריבועי | Publication, carrée | Publicación, cuadrada |
| Story | סטורי | Story | Historia |
| Leaderboard banner | באנר עליון | Bannière horizontale | Banner horizontal |
| Rectangle banner | באנר מלבני | Bannière rectangulaire | Banner rectangular |
| Large mobile banner | באנר גדול לנייד | Grande bannière mobile | Banner móvil grande |
| Mobile banner | באנר לנייד | Bannière mobile | Banner móvil |
| Half-page banner | באנר חצי עמוד | Bannière demi-page | Banner de media página |
| Newsletter banner | באנר לניוזלטר | Bannière de newsletter | Banner de newsletter |
| Feature tile | אריח תוכן | Vignette | Recuadro destacado |
| Concept A, full page | קונספט A, עמוד מלא | Concept A, pleine page | Concepto A, página completa |
| Concept C, full page | קונספט C, עמוד מלא | Concept C, pleine page | Concepto C, página completa |
