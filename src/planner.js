// Clash advice for the semester planner: when two planned courses meet at the
// same time, suggest which lecture to attend, from past students' feedback
// (data/courses.json "attendance").
//
// priority = % of past students who said attending the lectures was essential,
//            minus 20 points if the lectures are recorded (you can catch up).
// The course with the higher priority is the one to attend in person.

export const RECORDED_PENALTY = 20;

export function attendPriority(attendance) {
  if (!attendance) return 0;
  return attendance.lecturesEssential - (attendance.recorded ? RECORDED_PENALTY : 0);
}
