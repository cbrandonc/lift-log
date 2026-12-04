'use strict';
/* Extended exercise library. Each line: Name | Equipment | main muscles | supporting muscles | form cues (;-separated) | L = lower-body (bigger weight jumps)
   Muscle ids: chest fdelt sdelt rdelt biceps triceps forearms abs obliques traps lats upperback lowerback glutes quads hamstrings adductors calves */
const EXTRA_EXERCISES_RAW = `
Decline Bench Press|Barbell, decline bench|chest|triceps,fdelt|Lower to the lower chest; Shoulder blades pinned; Control the bar, no bounce|
Close-Grip Bench Press|Barbell, bench|triceps,chest|fdelt|Hands about shoulder width; Elbows tucked close to your sides; Touch the lower chest|
Smith Machine Bench Press|Smith machine|chest|fdelt,triceps|Set the bench so the bar touches mid-chest; Shoulder blades back; Full range|
Smith Machine Incline Press|Smith machine, incline bench|chest,fdelt|triceps|Bench at about 30°; Bar to upper chest; Elbows about 45°|
Machine Chest Press|Machine|chest|fdelt,triceps|Handles line up with mid-chest; Shoulder blades back; Get a full stretch|
Incline Machine Press|Machine|chest,fdelt|triceps|Handles at upper chest; Press up and in; Slow lowering|
Dumbbell Floor Press|Dumbbells|chest,triceps|fdelt|Pause when your elbows touch the floor; Elbows about 45°; Shoulder-friendly|
Floor Press|Barbell|chest,triceps|fdelt|Pause with your elbows on the floor; Press explosively; Great lockout builder|
Cable Crossover|Cable|chest|fdelt|Slight forward lean; Hug a big tree; Squeeze your hands together|
Pec Deck|Machine|chest|fdelt|Slight bend in the elbows; Stretch, then squeeze; Keep your chest up|
Incline Cable Fly|Cable, incline bench|chest|fdelt|Low pulleys, bench at 30°; Arc up and in; Upper chest focus|
Low-to-High Cable Fly|Cable|chest|fdelt|Pulleys low; Sweep up to chin height; Upper chest focus|
Dumbbell Fly|Dumbbells, bench|chest|fdelt|Fixed elbow bend; Lower until you feel a chest stretch; Don't go too deep|
Incline Push-up|Bodyweight, bench|chest|triceps,fdelt|Hands on a bench (easier); Body in a straight line; Chest to the bench|
Deficit Push-up|Bodyweight, plates|chest|triceps,fdelt|Hands on plates for extra depth; Body straight; Slow lowering|
Diamond Push-up|Bodyweight|triceps,chest|fdelt|Hands close together under your chest; Elbows back; Full range|
Weighted Dip|Dip belt|chest,triceps|fdelt|Lean forward for chest; Controlled depth; Shoulders down|
Assisted Dip|Assisted machine|chest,triceps|fdelt|Use enough assistance for clean reps; Shoulders down; Controlled depth|
Dumbbell Pullover|Dumbbell, bench|lats,chest|triceps|Slight elbow bend; Deep stretch overhead; Keep your ribs down|
Landmine Press|Barbell in landmine|fdelt,chest|triceps|Press up and forward; Brace your core; One arm or both|
Arnold Press|Dumbbells|fdelt,sdelt|triceps|Start with palms facing you; Rotate as you press; Smooth, no jerking|
Machine Shoulder Press|Machine|fdelt,sdelt|triceps|Handles at shoulder height; Press without arching; Control the lowering|
Seated Barbell Overhead Press|Barbell, bench|fdelt,sdelt|triceps|Back supported; Bar just in front of the face; Lock out overhead|
Push Press|Barbell|fdelt,sdelt|triceps,quads,glutes|Dip and drive with your legs; Press to lockout; Bar stays over mid-foot|
Cable Lateral Raise|Cable|sdelt|traps|Cable across your body; Lead with the elbow; Constant tension|
Machine Lateral Raise|Machine|sdelt|traps|Pads on the outside of the arms; Raise to shoulder height; Slow lowering|
Lean-Away Lateral Raise|Dumbbell, post|sdelt|traps|Hold a post and lean away; Raise to shoulder height; Big stretch at the bottom|
Front Raise|Dumbbells or plate|fdelt|sdelt|Raise to eye level; No swinging; Light weight|
Rear Delt Fly|Dumbbells|rdelt|upperback|Hinge forward with a flat back; Lead with the elbows; Light weight, high reps|
Reverse Pec Deck|Machine|rdelt|upperback|Arms nearly straight; Sweep back wide; Don't shrug|
Cable Rear Delt Fly|Cable|rdelt|upperback|Cross the cables; Pull apart wide; Squeeze at the back|
Upright Row|Barbell or cable|sdelt,traps|biceps|Wide grip; Elbows lead to shoulder height; Stop if your shoulders pinch|
Barbell Shrug|Barbell|traps|forearms|Straight up and down; Pause at the top; No rolling|
Dumbbell Shrug|Dumbbells|traps|forearms|Dumbbells at your sides; Shrug toward your ears; Pause and lower slowly|
Y-Raise|Dumbbells or cable|traps,sdelt|rdelt|Raise your arms into a Y; Thumbs up; Light and strict|
Pike Push-up|Bodyweight|fdelt|triceps|Hips high, body in an upside-down V; Head toward the floor between your hands; Press back up|
Handstand Push-up|Bodyweight, wall|fdelt,triceps|traps|Use a wall for balance; Lower your head to the floor under control; Press to lockout|
Pendlay Row|Barbell|upperback,lats|rdelt,biceps,lowerback|Torso parallel to the floor; Bar starts on the floor each rep; Explode up to the chest|
T-Bar Row|T-bar or landmine|upperback,lats|rdelt,biceps|Hinge at about 45°; Pull to your chest; Squeeze your shoulder blades|
Chest-Supported Row|Dumbbells, incline bench|upperback,lats|rdelt,biceps|Chest on the pad; Row toward your hips; Easy on the lower back|
Machine Row|Machine|upperback,lats|rdelt,biceps|Chest against the pad; Pull the elbows back; Full stretch forward|
Seal Row|Barbell, high bench|upperback,lats|rdelt,biceps|Lie face down on the bench; Row the bar to the bench; No body English|
Inverted Row|Bar or rings|upperback,lats|biceps,rdelt|Body straight; Chest to the bar; Bend your knees to make it easier|
Single-Arm Cable Row|Cable|lats,upperback|biceps|Reach forward for a stretch; Pull the elbow to your hip; Don't twist|
Kroc Row|Dumbbell|lats,upperback|biceps,forearms,traps|Heavy dumbbell, high reps; Some body English is okay; Straps help|
Close-Grip Lat Pulldown|Cable, V-handle|lats|biceps,upperback|Lean back slightly; Pull to your upper chest; Full stretch at the top|
Wide-Grip Lat Pulldown|Cable|lats|upperback,biceps|Grip wider than shoulders; Elbows down to your sides; Don't lean way back|
Single-Arm Lat Pulldown|Cable|lats|biceps|Pull the elbow down to your side; Big stretch at the top; Stay square|
Straight-Arm Pulldown|Cable|lats||Arms nearly straight; Sweep the bar to your thighs; Feel the lats|
Assisted Pull-up|Assisted machine|lats|biceps,upperback|Use enough help for clean reps; Full range; Slowly reduce the assistance|
Weighted Pull-up|Dip belt|lats|biceps,upperback,forearms|Strict reps only; Chin over the bar; Full hang at the bottom|
Neutral-Grip Pull-up|Pull-up bar|lats,biceps|upperback|Palms facing each other; Chest toward the bar; Easier on the shoulders|
Machine Pullover|Machine|lats||Elbows on the pads; Big stretch overhead; Pull down to your stomach|
Rack Pull|Barbell, rack|lowerback,glutes,traps|hamstrings,forearms|Pull from just below the knee; Flat back; Lock out tall|L
Back Extension|Back extension bench|lowerback,glutes|hamstrings|Hinge at the hips; Come up to a straight line, not past it; Hold a plate for load|L
Good Morning|Barbell|hamstrings,lowerback|glutes|Bar on your back; Push your hips back with soft knees; Flat back|L
Trap Bar Deadlift|Trap bar|quads,glutes|hamstrings,lowerback,traps,forearms|Stand in the middle; Push the floor away; More knee bend than a deadlift|L
Sumo Deadlift|Barbell|glutes,adductors,hamstrings|quads,lowerback,traps|Wide stance, toes out; Grip inside the knees; Push your knees out|L
Deficit Deadlift|Barbell, plate|glutes,hamstrings,lowerback|quads,traps,forearms|Stand on a 1–2" plate; Same setup as a deadlift; Builds speed off the floor|L
Dumbbell Romanian Deadlift|Dumbbells|hamstrings,glutes|lowerback,forearms|Push your hips back; Dumbbells slide down your thighs; Flat back|L
Single-Leg RDL|Dumbbell|hamstrings,glutes|lowerback|Hinge on one leg; Hips square to the floor; Slow and balanced|L
Kettlebell Swing|Kettlebell|glutes,hamstrings|lowerback,forearms,abs|Hike the bell back; Snap your hips forward; Arms just guide it|L
Farmer's Carry|Dumbbells or handles|forearms,traps|abs,obliques|Stand tall; Short, quick steps; Grip hard|
Suitcase Carry|Dumbbell|obliques,forearms|traps|Weight in one hand only; Don't lean; Walk slowly|
Goblet Squat|Dumbbell or kettlebell|quads,glutes|adductors,abs|Hold the weight at your chest; Elbows inside the knees; Sit straight down|L
Hack Squat|Machine|quads|glutes|Feet shoulder width; Go deep; Drive through mid-foot|L
Smith Machine Squat|Smith machine|quads,glutes|adductors|Feet slightly forward; Sit down and back; Full depth|L
Box Squat|Barbell, box|quads,glutes|hamstrings,lowerback|Sit back to the box; Pause without relaxing; Drive up|L
Pause Squat|Barbell|quads,glutes|adductors,lowerback|Pause 2 seconds in the hole; Stay tight; Drive up|L
Pendulum Squat|Machine|quads|glutes|Deep knee bend; Back flat on the pad; Smooth reps|L
Belt Squat|Belt squat machine|quads,glutes|adductors|Load hangs from your hips; Upright torso; Deep reps with no spine load|L
Split Squat|Bodyweight or dumbbells|quads,glutes|adductors|Long stance; Drop the back knee straight down; Front knee over your toes|L
Reverse Lunge|Dumbbells|quads,glutes|adductors|Step back; Lower until both knees are at 90°; Push through the front heel|L
Walking Lunge|Dumbbells|quads,glutes|adductors,hamstrings|Long strides; Torso tall; Control each step|L
Step-up|Box, dumbbells|quads,glutes||Whole foot on the box; Drive through the top leg; Don't push off the bottom foot|L
Sissy Squat|Bodyweight|quads||Lean back as your knees go forward; Hold something for balance; Big quad stretch|
Leg Press (Single-Leg)|Leg press|quads,glutes||One foot centered on the platform; Lower back stays down; Same depth each rep|L
Seated Leg Curl|Machine|hamstrings||Thigh pad snug; Curl fully; Lean forward slightly for more stretch|
Lying Leg Curl|Machine|hamstrings|calves|Hips pressed down; Curl to your glutes; Slow lowering|
Nordic Curl|Bodyweight, anchor|hamstrings|calves|Anchor your heels; Lower as slowly as you can; Push off the floor to come back up|
Glute-Ham Raise|GHR bench|hamstrings,glutes|calves|Knees behind the pad; Lower with a straight body; Curl back up|
Cable Pull-through|Cable, rope|glutes,hamstrings|lowerback|Face away from the cable; Hinge back; Snap your hips forward|L
Glute Bridge|Bodyweight or barbell|glutes|hamstrings|Feet close to your butt; Drive your hips up; Squeeze at the top|L
Single-Leg Hip Thrust|Bench|glutes|hamstrings|Upper back on the bench; One foot planted; Hips level|
Cable Glute Kickback|Cable, ankle strap|glutes|hamstrings|Slight forward lean; Kick back and up; Squeeze the glute|
Hip Abduction Machine|Machine|glutes||Push your knees out; Pause; Lean forward slightly for more upper glute|
Hip Adduction Machine|Machine|adductors||Squeeze your knees together; Controlled stretch; Don't bounce|
Copenhagen Plank|Bench|adductors|obliques|Top leg on the bench; Hips lifted; Start with the knee on the bench|
Seated Calf Raise|Machine|calves||Pads on your thighs; Deep stretch at the bottom; Pause at the top|
Standing Calf Raise|Machine|calves||Straight knees; Full stretch; Pause at the top|
Single-Leg Calf Raise|Step, dumbbell|calves||One foot on the edge of a step; Full range; Hold a dumbbell to progress|
Leg Press Calf Raise|Leg press|calves||Balls of your feet on the bottom edge; Knees straight; Full range|
EZ Bar Curl|EZ bar|biceps|forearms|Angled grip, easier on the wrists; Elbows still; Full range|
Preacher Curl|Preacher bench, EZ bar or dumbbell|biceps|forearms|Armpits on the pad; Lower all the way; Don't let it drop|
Incline Dumbbell Curl|Dumbbells, incline bench|biceps|forearms|Arms hang behind you; Big stretch; Curl without moving the elbows|
Cable Curl|Cable|biceps|forearms|Elbows pinned; Squeeze at the top; Constant tension|
Concentration Curl|Dumbbell|biceps||Elbow braced on your inner thigh; Curl up and squeeze; Slow lowering|
Spider Curl|Dumbbells or EZ bar, incline bench|biceps||Chest on the incline pad; Arms hang straight down; Hard squeeze at the top|
Bayesian Curl|Cable|biceps||Face away from the cable; Arm behind your body; Big stretch|
Reverse Curl|EZ bar|forearms,biceps||Palms down; Elbows still; Light weight|
Rope Hammer Curl|Cable, rope|biceps,forearms||Thumbs up; Elbows pinned; Squeeze|
Zottman Curl|Dumbbells|biceps,forearms||Curl up palms up; Rotate to palms down at the top; Lower slowly|
Machine Bicep Curl|Machine|biceps||Elbows lined up with the pivot point; Full range; Slow lowering|
Wrist Curl|Barbell or dumbbells|forearms||Forearms on your thighs; Curl the wrist up; Full range|
Reverse Wrist Curl|Barbell or dumbbells|forearms||Palms down; Lift with the back of the hand; Light weight|
Cable Overhead Triceps Extension|Cable, rope|triceps||Face away from the cable; Elbows forward; Deep stretch behind your head|
Triceps Kickback|Dumbbell or cable|triceps||Upper arm parallel to the floor; Straighten fully; Squeeze|
Single-Arm Triceps Pushdown|Cable|triceps||Elbow pinned to your side; Full lockout; Control the way up|
JM Press|Barbell, bench|triceps|chest|Lower the bar toward your chin with elbows forward; Press back up; Moderate weight|
Bench Dip|Bench|triceps|chest,fdelt|Hands on the bench behind you; Lower to about 90° at the elbow; Shoulders down|
Machine Triceps Extension|Machine|triceps||Elbows on the pad; Full extension; Slow lowering|
Crunch|Bodyweight|abs||Curl your ribs toward your hips; Lower back stays down; Exhale at the top|
Decline Sit-up|Decline bench|abs|obliques|Curl up one vertebra at a time; Control the way down; Hold a plate to progress|
Ab Wheel Rollout|Ab wheel|abs|lats,obliques|Start on your knees; Roll out with a flat back; Pull back with your abs|
Dead Bug|Bodyweight|abs|obliques|Lower back pressed to the floor; Extend opposite arm and leg; Slow and controlled|
Side Plank|Bodyweight|obliques|abs|Elbow under your shoulder; Hips high; Body in a straight line|
Russian Twist|Bodyweight or plate|obliques|abs|Lean back slightly; Rotate your ribcage, not just your arms; Controlled|
Pallof Press|Cable or band|obliques,abs||Stand side-on to the cable; Press out and resist the rotation; Hold 2 seconds|
Cable Woodchop|Cable|obliques|abs|Rotate from the hips and torso; Arms stay long; Control the way back|
Lying Leg Raise|Bodyweight|abs||Lower back stays down; Lower your legs slowly; Bend your knees to make it easier|
Captain's Chair Knee Raise|Captain's chair|abs|obliques|Back against the pad; Curl your knees up toward your chest; No swinging|
Reverse Crunch|Bodyweight|abs|obliques|Curl your hips off the floor; Control the way down; No momentum|
Bicycle Crunch|Bodyweight|abs,obliques||Elbow toward the opposite knee; Slow, full rotation; Extend the other leg|
Hollow Body Hold|Bodyweight|abs||Lower back pressed down; Arms and legs extended; Hold|
Mountain Climber|Bodyweight|abs|obliques,quads|Hands under your shoulders; Drive the knees fast; Hips level|
Machine Crunch|Machine|abs||Curl your spine; Exhale hard; Slow return|
Power Clean|Barbell|glutes,hamstrings,traps|quads,upperback,calves|Explode with your hips; Shrug and pull under; Catch on the front of your shoulders|L
Hang Clean|Barbell|traps,glutes,hamstrings|quads,upperback|Start at mid-thigh; Explode up; Fast elbows|L
Thruster|Barbell or dumbbells|quads,fdelt|glutes,triceps|Front squat into a press; Use the leg drive; One smooth motion|L
Burpee|Bodyweight|quads,chest|fdelt,triceps,abs|Chest to the floor; Jump your feet in; Jump up|
Box Jump|Box|quads,glutes|calves|Swing your arms; Land softly; Step down, don't jump down|
Sled Push|Sled|quads,glutes|calves|Low body angle; Drive through the balls of your feet; Short, powerful steps|L
Turkish Get-up|Kettlebell|abs,obliques|fdelt,glutes|Eyes on the bell; Move one step at a time; Arm locked overhead|
`;

const EXTRA_EXERCISES = EXTRA_EXERCISES_RAW.trim().split('\n').map(line => {
  const [name, eq, p, s, cues, L] = line.split('|');
  return { name: name.trim(), eq, p: p ? p.split(',') : [], s: s ? s.split(',') : [], cues: cues.split(';').map(c => c.trim()).filter(Boolean), lower: L === 'L' };
});

for (const x of EXTRA_EXERCISES) {
  if (!MUSCLE_MAP[x.name]) MUSCLE_MAP[x.name] = { p: x.p, s: x.s };
  if (!EXERCISE_GUIDE[x.name]) EXERCISE_GUIDE[x.name] = { m: [...x.p, ...x.s].map(m => MUSCLE_NAMES[m]).join(', '), eq: x.eq, lower: x.lower, a: [], cues: x.cues };
}

/* Body-part groups for browsing and filtering. An exercise's group is that of its first main muscle. */
const BODY_GROUPS = { Chest: ['chest'], Back: ['lats', 'upperback', 'lowerback', 'traps'], Shoulders: ['fdelt', 'sdelt', 'rdelt'], Arms: ['biceps', 'triceps', 'forearms'], Legs: ['quads', 'hamstrings', 'glutes', 'adductors', 'calves'], Core: ['abs', 'obliques'] };
function groupOfMuscles(mu) { const m = mu.p[0]; return Object.keys(BODY_GROUPS).find(g => BODY_GROUPS[g].includes(m)) || 'Other'; }
const inGroup = (mu, g) => g === 'All' || mu.p.some(m => (BODY_GROUPS[g] || []).includes(m));

/* Other exercises that train the same main muscles (used when a guide has no hand-written alternatives). */
function autoAlts(name) {
  const mu = MUSCLE_MAP[name]; if (!mu) return [];
  const key = mu.p.slice().sort().join();
  const same = Object.keys(MUSCLE_MAP).filter(n => n !== name && MUSCLE_MAP[n].p.slice().sort().join() === key);
  const near = Object.keys(MUSCLE_MAP).filter(n => n !== name && !same.includes(n) && MUSCLE_MAP[n].p[0] === mu.p[0]);
  return [...same, ...near].slice(0, 6);
}
