// Offline investigation; run with Node 22. No I/O except the summary.
import {globalMailCandidate} from "../src/lib/scheduled-mail-calendar.ts";
const dayMs = 86400000;
const start = Date.UTC(2026,0,1), end = Date.UTC(2036,0,1);
for (const hour of [0,6,10,11,12,15,18,23]) {
  let allowed=0, gap=0, longest=0, endOfGap, missedWeeks=0;
  let permittedThisWeek = true;
  for (let day=start; day<end; day+=dayMs) {
    const date = new Date(day+hour*3600000);
    if (date.getUTCDay()===0) {
      if (!permittedThisWeek) missedWeeks++;
      permittedThisWeek=false;
    }
    if (globalMailCandidate(date)==="allowed") {
      allowed++;
      permittedThisWeek=true;
      gap=0;
    } else if (++gap>longest) {
      longest=gap;
      endOfGap=date;
    }
  }
  console.log({hour, allowed, longestBlockedRun:longest,
    startOfRun:new Date(+endOfGap-(longest-1)*dayMs).toISOString().slice(0,10),
    endOfRun:endOfGap.toISOString().slice(0,10), fullSundayWeeksWithoutProbe:missedWeeks});
}
