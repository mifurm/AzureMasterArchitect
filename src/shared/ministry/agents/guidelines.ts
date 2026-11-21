/**
 * SYNTHETIC DEMO PROTOCOL, NOT AN OPERATIONAL GUIDELINE.
 *
 * Short English passages that stand in for a protocol library so that the retrieval agent has something to find.
 * They were written for this demo, are generic and incomplete on purpose, have not been reviewed by any clinician,
 * rescue officer or police officer, and must never be used to handle a real emergency. The ids follow the
 * `SYNTHETIC-DEMO-0.1 §n` convention of the rest of the demo.
 */

export const guidelineDisclaimer =
  "Synthetic demo protocol, not an operational guideline. The passages were written for this demo and have not been reviewed by any professional.";

export const guidelineVersion = "SYNTHETIC-DEMO-0.1";

export type GuidelineAgency = "ems" | "rescue" | "police" | "none";

export interface GuidelinePassage {
  /** "SYNTHETIC-DEMO-0.1 §1" */
  id: string;
  /** Machine-readable topic, used as the gold label of the retrieval evaluation. */
  topic: string;
  title: string;
  text: string;
  /** Capabilities a response unit needs for this topic (same vocabulary as the unit list in orchestrator.ts). */
  needs: readonly string[];
  /** The kind of unit the passage points at. */
  agency: GuidelineAgency;
  synthetic: true;
}

interface PassageSpec {
  topic: string;
  title: string;
  text: string;
  needs: readonly string[];
  agency: GuidelineAgency;
}

const specs: readonly PassageSpec[] = [
  {
    topic: "chest-pain", title: "Chest pain", agency: "ems", needs: ["ALS", "cardiac monitoring"],
    text: "Ask whether the person is awake and breathing normally, when the chest pain started, whether it spreads to the arm, jaw or back, and whether there is sweating, nausea or shortness of breath. A possible heart attack is time-critical: prepare advanced life support with cardiac monitoring and keep the caller on the line."
  },
  {
    topic: "stroke", title: "Suspected stroke", agency: "ems", needs: ["ALS"],
    text: "Ask about sudden weakness or numbness of the face, arm or leg on one side, a drooping face, slurred or confused speech, loss of balance or a sudden severe headache. Note the exact time the signs began. A suspected stroke is time-critical: no food or drink, prepare advanced life support."
  },
  {
    topic: "fall", title: "Fall", agency: "ems", needs: ["BLS"],
    text: "Ask how far the person fell, for example from stairs, a ladder or a roof, whether they are awake, whether they can move their arms and legs, whether there is bleeding or severe pain in the neck, back or hip, and whether they hit their head. Advise the caller not to move the person unless there is danger. An older person who cannot get up needs a prompt check."
  },
  {
    topic: "unconscious", title: "Unconscious person", agency: "ems", needs: ["ALS"],
    text: "Ask whether the person responds to voice or touch and whether they are breathing normally. If breathing normally, advise placing them on their side and staying with them; if not breathing normally, switch to suspected cardiac arrest. Ask about injury, drugs, alcohol, diabetes or a seizure. A collapsed, unresponsive person is time-critical."
  },
  {
    topic: "fire", title: "Fire or smoke in a building", agency: "rescue", needs: ["firefighting", "rescue"],
    text: "Ask for the exact address and floor, whether anyone is inside or trapped, whether the caller is safe and what is burning. Advise leaving the building, closing doors behind, not using the lift and meeting the crew outside. Alert fire and rescue; smoke or flames in a stairwell endanger other residents."
  },
  {
    topic: "road-accident", title: "Road traffic accident", agency: "ems", needs: ["ALS", "rescue"],
    text: "Ask for the location and direction of travel, the number of vehicles and injured people, whether anyone is trapped, whether fuel is leaking or a vehicle is on fire and whether the road is blocked. Advise switching on hazard lights, staying clear of traffic and not moving injured people unless there is danger. A crash or collision with trapped people needs rescue."
  },
  {
    topic: "drowning", title: "Drowning or person in the water", agency: "rescue", needs: ["water rescue", "ALS"],
    text: "Ask where the person is, whether they are still in the water, whether they are breathing and how long they were submerged in the pool, lake or sea. Advise the caller not to enter the water, to throw something that floats, and to start resuscitation if the person is not breathing normally after being pulled out."
  },
  {
    topic: "choking", title: "Choking", agency: "ems", needs: ["ALS"],
    text: "Ask whether the person can cough, speak or breathe. A person who has swallowed food or an object and cannot breathe or speak has a blocked airway: advise back blows and abdominal thrusts for an adult, or back blows and chest thrusts for an infant, and be ready to start resuscitation if they become unresponsive. Send an ambulance."
  },
  {
    topic: "bleeding", title: "Severe bleeding", agency: "ems", needs: ["ALS"],
    text: "Ask where the blood is coming from, how much has been lost, and whether it spurts or soaks through cloth. Advise firm continuous pressure on the wound with a clean cloth, keeping the person lying down, and not removing objects stuck in the wound. Heavy bleeding from a cut or injury is time-critical."
  },
  {
    topic: "poisoning", title: "Poisoning or overdose", agency: "ems", needs: ["ALS"],
    text: "Ask what was swallowed or inhaled, how much, when, and the person's age and weight, and keep the packaging. Ask whether the person is awake and breathing. Do not induce vomiting. Tablets, medicine, cleaning products or alcohol swallowed on purpose are time-critical and may need police for safety."
  },
  {
    topic: "cardiac-arrest", title: "Suspected cardiac arrest", agency: "ems", needs: ["ALS", "cardiac monitoring"],
    text: "If the person is unresponsive and not breathing normally, start chest compressions with the caller at once and send the nearest defibrillator if one is known. Count aloud, keep the caller on the line and prepare advanced life support. No pulse and no breathing means cardiac arrest."
  },
  {
    topic: "domestic-violence", title: "Domestic violence", agency: "police", needs: ["police patrol"],
    text: "If the caller cannot speak freely, use yes and no questions. Ask whether the aggressor is still present, whether weapons are involved, whether anyone is injured and where the caller can go safely. Send police and add an ambulance if there are injuries. A partner who hits or threatens the caller is an assault."
  },
  {
    topic: "missing-child", title: "Missing child", agency: "police", needs: ["police patrol"],
    text: "Ask the child's age, name, clothing, the place and time the child was last seen, whether the child has a medical condition and whether water or a road is nearby. Ask the caller to search the immediate surroundings while on the line. A lost or missing young child is a priority for police."
  },
  {
    topic: "breathing", title: "Difficulty breathing", agency: "ems", needs: ["ALS"],
    text: "Ask whether the person can speak in full sentences, whether they have asthma, heart or lung disease, whether there is wheezing or blue lips and whether it began suddenly. Advise sitting upright and helping with prescribed medication. Shortness of breath or an asthma attack calls for advanced life support."
  },
  {
    topic: "seizure", title: "Seizure", agency: "ems", needs: ["ALS"],
    text: "Ask whether the shaking has stopped, how long it lasted, whether it is the first seizure, whether the person has epilepsy and whether they are breathing. Advise protecting the head, putting nothing in the mouth and placing the person on their side afterwards. Convulsions that last more than a few minutes are time-critical."
  },
  {
    topic: "burns", title: "Burns and scalds", agency: "ems", needs: ["ALS"],
    text: "Ask what caused the burn, such as boiling water, a hot surface or a chemical, how large the area is, whether the face or airway is involved and the person's age. Advise cooling the skin with running water for several minutes and removing rings and loose clothing. Do not apply creams or ice."
  },
  {
    topic: "allergic", title: "Severe allergic reaction", agency: "ems", needs: ["ALS"],
    text: "Ask about swelling of the face, tongue or throat, difficulty breathing, hives, dizziness and the trigger, such as an insect sting, food or medicine. If the person carries an adrenaline auto-injector, advise using it at once. Anaphylaxis is time-critical."
  },
  {
    topic: "diabetic", title: "Diabetic emergency", agency: "ems", needs: ["ALS"],
    text: "Ask whether the person has diabetes, whether they have eaten, when they last took insulin and whether they are confused, sweating or drowsy. Low blood sugar is likely if they are shaky and sweaty: if awake and able to swallow, advise sugar; if drowsy or unresponsive, give nothing by mouth and treat as unconscious."
  },
  {
    topic: "childbirth", title: "Childbirth", agency: "ems", needs: ["ALS"],
    text: "Ask how far along the pregnancy is, how often and how long the contractions last, whether the waters have broken, whether there is bleeding and whether the baby's head is visible. Advise staying calm and lying down. A woman in labour with contractions needs an ambulance; stay on the line."
  },
  {
    topic: "head-injury", title: "Head injury", agency: "ems", needs: ["ALS"],
    text: "Ask how it happened, whether the person lost consciousness, vomited, is confused or sleepy, or has bleeding or fluid from the nose or ears. Advise keeping the person still and watching them closely. A blow to the head with reduced consciousness is time-critical."
  },
  {
    topic: "gas-leak", title: "Gas leak or carbon monoxide", agency: "rescue", needs: ["firefighting", "hazmat"],
    text: "Ask whether anyone has a headache, dizziness or nausea, whether there is a smell of gas and where the source is. Advise leaving the building at once, opening doors on the way out, and not using switches, lighters or phones inside. Alert rescue for a gas leak or carbon monoxide alarm."
  },
  {
    topic: "electric-shock", title: "Electric shock", agency: "ems", needs: ["ALS"],
    text: "Ask whether the person is still in contact with the source and whether the current is off. Advise the caller not to touch the person until the power is switched off. Ask about breathing and burns, and prepare for cardiac arrest after an electric shock or a lightning strike."
  },
  {
    topic: "hypothermia", title: "Hypothermia or cold exposure", agency: "ems", needs: ["ALS"],
    text: "Ask how long the person was in the cold or in cold water, whether they are shivering, confused or drowsy and whether they are awake. Advise moving them to shelter, removing wet clothing and wrapping them in dry layers. Handle a person who is very cold gently."
  },
  {
    topic: "mental-health", title: "Mental health crisis or self-harm", agency: "ems", needs: ["ALS"],
    text: "Stay calm and keep the caller talking. Ask directly whether the caller is in immediate danger, has taken anything or has the means nearby. Send help at once if the danger is immediate and consider police for safety. A caller who talks about suicide or self-harm must not be left alone on the line."
  },
  {
    topic: "moose-collision", title: "Collision with a moose or other large animal", agency: "police", needs: ["police patrol"],
    text: "Ask for the location, whether anyone is injured, whether the vehicle can be moved and whether the animal is injured and on the road. Advise hazard lights and a warning triangle and keeping away from an injured moose, deer or reindeer. Notify police, who arrange for the animal to be dealt with."
  },
  {
    topic: "ice-rescue", title: "Person through the ice", agency: "rescue", needs: ["water rescue", "rescue"],
    text: "Ask where on the lake or sea, how many people, whether the person is still holding on to the ice edge and how far they are from the shore. Advise the caller not to walk onto the ice, to throw a rope or pole from the shore and to keep calling. Alert rescue for a person who fell through thin ice."
  },
  {
    topic: "forest-fire", title: "Forest, grass or terrain fire", agency: "rescue", needs: ["firefighting", "rescue"],
    text: "Ask where the fire is, how large it is, the wind direction, whether buildings or people are near and whether it is spreading. Advise moving away upwind and not trying to fight a large fire. Alert fire and rescue to a forest or grass fire."
  },
  {
    topic: "non-emergency", title: "Non-emergency enquiry or dialling error", agency: "none", needs: [],
    text: "Confirm that nobody is in danger or injured and that no crime is in progress. If not, direct the caller to the right service, such as the health advice line or the local police number, and record the call. Never end the call before safety is confirmed; an accidental call or a wrong number still needs a check."
  },
  {
    topic: "armed-threat", title: "Violence or armed threat in progress", agency: "police", needs: ["police patrol"],
    text: "Ask whether the caller is safe, where the aggressor is, what weapon, such as a knife or gun, how many people are involved and what they look like. Advise the caller to move to safety, lock a door and stay quiet. Do not approach the aggressor. Alert police at once."
  },
  {
    topic: "abdominal-pain", title: "Severe abdominal pain", agency: "ems", needs: ["BLS"],
    text: "Ask where the pain is, how long it has lasted, whether it is constant or comes in waves, and whether there is vomiting, blood, fever, pregnancy or a hard stomach. Advise not eating or drinking. Sudden severe stomach pain with collapse is time-critical."
  }
];

export const guidelinePassages: readonly GuidelinePassage[] = specs.map((spec, index) => ({
  id: `${guidelineVersion} §${index + 1}`,
  topic: spec.topic,
  title: spec.title,
  text: spec.text,
  needs: spec.needs,
  agency: spec.agency,
  synthetic: true
}));

export const passageByTopic = (topic: string): GuidelinePassage => {
  const found = guidelinePassages.find((passage) => passage.topic === topic);
  if (!found) throw new RangeError(`Unknown guideline topic ${topic}`);
  return found;
};

export const passageById = (id: string): GuidelinePassage | undefined => guidelinePassages.find((passage) => passage.id === id);
