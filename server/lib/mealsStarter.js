// Starter foods, recipes and week. Generic data only: nothing personal belongs here.
// Every number is an editable estimate; ids are internal and never shown.

const g = (id, name, state, kcal, protein, extra = {}) => ({ id, name, state, unit: 'g', ref_qty: 100, kcal, protein, ...extra })
const each = (id, name, state, unit_label, kcal, protein, extra = {}) => ({ id, name, state, unit: 'each', unit_label, ref_qty: 1, kcal, protein, ...extra })

const PLAIN_FOODS = [
  g('oats', 'Oats', 'dry', 380, 13, { notes: 'Weigh your usual scoop once and save it as a measure.', pack_qty: 1000 }),
  g('chia', 'Chia seeds', 'dry', 486, 16),
  { id: 'milk', name: 'Semi-skimmed milk', state: '', unit: 'ml', ref_qty: 100, kcal: 50, protein: 3.6, pack_qty: 2272 },
  each('egg', 'Whole egg', '', 'egg', 72, 7.1, { pack_qty: 12 }),
  g('egg-whites', 'Liquid egg whites', 'uncooked', 52, 11, { pack_qty: 500, measures: [{ name: 'About 3 whites', qty: 100 }, { name: 'About 6 whites', qty: 200 }], notes: 'If your carton lists nutrition per 100 ml, add it as a new food measured in ml.' }),
  each('bagel', 'Wholemeal bagel', '', 'bagel', 250, 10, { pack_qty: 5 }),
  each('wrap', 'Wholemeal wrap', '', 'wrap', 190, 6, { pack_qty: 8 }),
  each('seeded-bread', 'Seeded bread', '45.8 g slice', 'slice', 134, 4.9),
  g('chicken', 'Chicken breast', 'cooked, skinless', 165, 31, { buy_yield: 0.73, buy_state: 'raw' }),
  g('wings', 'Chicken wings', 'cooked, no bones', 254, 23.8, { bone_in: 1, buy_yield: 0.37, buy_state: 'raw, bone-in', notes: 'Meat and skin only. Add extra oil, breading or sweet glaze as its own ingredient.' }),
  g('salmon', 'Salmon', 'cooked', 206, 22, { buy_yield: 0.87, buy_state: 'raw' }),
  g('tuna', 'Tuna in water', 'drained', 116, 25.5, { measures: [], notes: 'Save a "tin" measure with the drained weight on your label.' }),
  g('white-beans', 'White beans', 'cooked, plain', 125, 8, { pack_qty: 240, buy_state: 'tinned, drained' }),
  g('rice', 'White rice', 'cooked, plain', 130, 2.7, { buy_yield: 2.7, buy_state: 'dry' }),
  g('sweet-potato', 'Sweet potato', 'cooked', 90, 2, { buy_yield: 0.85, buy_state: 'raw' }),
  g('peas-corn', 'Peas + sweetcorn', 'cooked, half each', 88, 4.4, { buy_parts: [{ name: 'Frozen peas', share: 0.5 }, { name: 'Sweetcorn', share: 0.5 }] }),
  g('carrots', 'Carrots or peppers', 'estimated side', 30, 2),
  each('cob', 'Corn on the cob', '', 'cob', 85, 3.4),
  { id: 'oil', name: 'Cooking oil', state: 'across the meal', unit: 'g', ref_qty: 1, kcal: 9, protein: 0, carbs: 0, fat: 1, fibre: 0, is_oil: 1 },
  g('peanuts', 'Unsalted peanuts', '', 600, 25),
  g('grapes', 'Grapes', '', 69, 0.7),
  each('apple', 'Apple', 'medium', 'apple', 95, 0.5),
  each('orange', 'Orange', 'medium', 'orange', 62, 1.2),
  each('banana', 'Banana', 'medium', 'banana', 105, 1.3),
  g('dry-rice', 'White rice', 'dry', 360, 7),
  g('tomatoes', 'Chopped tomatoes', 'tinned', 22, 1.1, { pack_qty: 400 }),
  g('onion', 'Onion', 'raw', 40, 1.1),
]

const items = (...pairs) => pairs.map(([food_id, qty]) => ({ key: food_id, food_id, qty }))

// Family pots: placeholders to overwrite with your own weights.
export const STARTER_POTS = [
  { id: 'pot-jollof', name: 'Jollof rice', pot: { items: items(['dry-rice', 500], ['tomatoes', 400], ['carrots', 200], ['onion', 150], ['oil', 80]), cooked_weight: 1900, portions: 6 } },
  { id: 'pot-beans', name: 'Seasoned white beans', pot: { items: items(['white-beans', 960], ['carrots', 150], ['onion', 150], ['oil', 60]), cooked_weight: 1200, portions: 6 } },
  { id: 'pot-stew', name: 'Tomato and pepper stew', pot: { items: items(['tomatoes', 800], ['carrots', 300], ['onion', 200], ['oil', 80]), cooked_weight: 1000, portions: 8 } },
].map((p) => ({ ...p, state: 'family pot', source: 'estimate', notes: 'A rough starting pot. Enter what you really used, including all the oil, then the cooked weight.' }))

export const STARTER_FOODS = PLAIN_FOODS

const SIDES = [['peas-corn', 150], ['carrots', 100], ['oil', 10]]
const COB_SIDES = [['cob', 1], ['carrots', 100], ['oil', 10]]

const CHICKEN = 'Season the raw chicken, then oven-cook or air-fry it following the pack and appliance guidance. Check the thickest part reaches 75°C for 30 seconds. Rest it, then weigh the cooked portion.'
const VEG = 'Wash and slice the carrots or peppers. Cook the peas and sweetcorn as the pack says.'
const COB = 'Wash and slice the carrots or peppers. Cook the cob as the pack says.'
const POTATO = 'Wash the sweet potato and pierce it all over. Microwave on a suitable plate, turning halfway, until soft all the way through. Split it and weigh your portion.'
const RICE = 'Weigh the cooked rice. If it is leftover rice, reheat it once only, until steaming all the way through.'
const RICE_LATER = 'Saving rice? Cool it quickly, ideally within an hour, then keep it in the fridge for up to 24 hours.'
const OIL = 'The oil amount covers the whole plate, including marinade. It is not extra oil to pour on.'

const L3 = items(['chicken', 150], ['sweet-potato', 300], ...COB_SIDES)
const L1 = items(['chicken', 150], ['rice', 200], ...SIDES)
const L2 = items(['chicken', 100], ['white-beans', 150], ['rice', 150], ...SIDES)
const D1 = (...fish) => items(...fish, ['sweet-potato', 300], ...SIDES)
const swap = (list, from, to) => list.map((i) => (i.food_id === from ? { ...i, key: to, food_id: to } : i))

export const STARTER_RECIPES = [
  {
    id: 'b1', name: 'Banana and chia oats with a boiled egg', slots: ['breakfast'], prep_min: 3, cook_min: 10,
    items: items(['oats', 80], ['milk', 250], ['chia', 10], ['banana', 1], ['egg', 1]),
    steps: ['Boil the egg until set, then cool and peel it.', 'Simmer the oats with the milk as the packet says, stirring.', 'Stir in the chia and top with sliced banana.', 'Serve the egg alongside.'],
  },
  {
    id: 'b2', name: 'Omelette bagel', slots: ['breakfast'], prep_min: 5, cook_min: 8,
    items: items(['egg', 1], ['egg-whites', 100], ['oil', 5], ['bagel', 1], ['banana', 1], ['milk', 250]),
    steps: ['Whisk the egg and whites with seasoning.', 'Heat the oil in a non-stick pan. Cook the eggs until set, then fold.', 'Toast the bagel and fill it with the omelette.', 'Serve with the milk and banana.'],
  },
  {
    id: 'l1', name: 'Pepper chicken and rice', slots: ['lunch', 'dinner'], prep_min: 10, cook_min: 25, time_note: 'About 10 min if the chicken and rice are already cooked', items: L1,
    steps: ['Season the chicken with pepper, garlic and chilli.', CHICKEN, RICE, VEG, 'Slice the chicken and serve it over the rice and vegetables.', OIL, RICE_LATER],
    variants: [
      { id: 'suya', name: 'Suya-spiced', steps: ['Season the chicken with suya spice. If your mix has ground peanuts, weigh what you use and add it as peanuts.', CHICKEN, RICE, VEG, 'Slice the chicken and serve it over the rice and vegetables.', OIL, RICE_LATER] },
      { id: 'jollof', name: 'With family-pot jollof', items: swap(L1, 'rice', 'pot-jollof') },
    ],
  },
  {
    id: 'l2', name: 'Nigerian white beans and rice bowl', slots: ['lunch', 'dinner'], prep_min: 10, cook_min: 25, time_note: 'About 10 min if the chicken, beans and rice are already cooked', items: L2,
    steps: [CHICKEN, 'Warm the beans with onion and pepper.', RICE, VEG, 'Portion the rice and sliced chicken, spoon the beans alongside and add the vegetables.', OIL, RICE_LATER],
    variants: [{ id: 'pot', name: 'With family-pot beans', items: swap(L2, 'white-beans', 'pot-beans') }],
  },
  {
    id: 'l3', name: 'Chicken, sweet potato and corn', slots: ['lunch', 'dinner'], prep_min: 5, cook_min: 25, time_note: 'About 12 min if the chicken is already cooked', items: L3,
    steps: [CHICKEN, POTATO, COB, 'Slice the chicken and serve it with the potato, corn and vegetables.', OIL],
  },
  {
    id: 'l4', name: 'Chicken and white bean bowl', slots: ['lunch', 'dinner'], prep_min: 10, cook_min: 25, time_note: 'About 12 min if the chicken is already cooked. Beans are ready cooked', items: items(['chicken', 100], ['white-beans', 150], ['sweet-potato', 200], ...SIDES),
    steps: [CHICKEN, POTATO, 'Cube the cooked sweet potato.', VEG, 'Warm the chicken and beans until steaming, then assemble with the vegetables. No stew needed.', OIL],
  },
  {
    id: 'd1', name: 'Lemon and garlic salmon', slots: ['dinner', 'lunch'], prep_min: 5, cook_min: 20, items: D1(['salmon', 140]),
    steps: ['Season the salmon with lemon, garlic and pepper.', 'Bake it as the pack says, until opaque and flaking. Weigh the cooked portion.', POTATO, VEG, 'Serve the salmon with the potato and vegetables.', OIL],
    variants: [
      { id: 'half', name: 'Half salmon', items: D1(['salmon', 70], ['chicken', 55], ['rice', 40]), steps: ['Season the salmon with lemon, garlic and pepper.', 'Bake it as the pack says, until opaque and flaking. Weigh the cooked portion.', CHICKEN, RICE, POTATO, VEG, 'Serve everything together.', OIL] },
      { id: 'none', name: 'No salmon', items: D1(['chicken', 110], ['rice', 80]), steps: ['Season the chicken with lemon, garlic and pepper.', CHICKEN, RICE, POTATO, VEG, 'Serve everything together.', OIL] },
    ],
  },
  {
    id: 'd2', name: 'Spicy air-fried wings', slots: ['dinner', 'lunch'], prep_min: 5, cook_min: 25, items: items(['wings', 120], ['sweet-potato', 300], ...SIDES),
    steps: ['Season the wings with your dry spices.', 'Air-fry in a single layer, turning during cooking. Check the thickest part, away from the bone, reaches 75°C for 30 seconds.', POTATO, VEG, 'Weigh the cooked wings before eating. Weigh the bones and scraps afterwards and subtract them.', 'Add any extra oil, breading or sweet glaze as its own ingredient.', OIL],
  },
  {
    id: 'd3', name: 'Loaded tuna and egg sweet potato', slots: ['dinner', 'lunch'], prep_min: 8, cook_min: 12, items: items(['sweet-potato', 350], ['tuna', 100], ['egg', 1], ...COB_SIDES),
    steps: ['Boil the egg until set, then peel it.', POTATO, COB, 'Drain and weigh the tuna. Mash it with the egg, lemon and seasoning.', 'Spoon the tuna and egg into the hot potato and add the corn and vegetables.', OIL],
  },
  {
    id: 'd4', name: 'Chicken and egg fried rice with beans', slots: ['dinner', 'lunch'], prep_min: 10, cook_min: 12, time_note: 'With the chicken, rice and beans already cooked', items: items(['chicken', 50], ['egg', 1], ['rice', 150], ['white-beans', 150], ...SIDES),
    steps: ['Need to cook chicken first? ' + CHICKEN, VEG, 'Scramble the egg in part of the measured oil, then set it aside.', 'Stir-fry the rice, chicken and vegetables until steaming hot all the way through. Reheat leftover rice once only.', 'Fold the egg back in.', 'Warm the beans and serve them alongside.', OIL],
  },
  {
    id: 'd5', name: 'Tuna and egg wrap', slots: ['dinner', 'lunch'], prep_min: 8, cook_min: 10, items: items(['tuna', 100], ['egg', 1], ['wrap', 1], ['sweet-potato', 150], ...SIDES),
    steps: ['Boil the egg until set, then peel it.', POTATO, VEG, 'Drain and weigh the tuna. Mash it with the egg and season.', 'Fill the wrap and roll it tightly.', 'Serve the potato and vegetables alongside.', OIL],
  },
  {
    id: 'd6', name: 'Paprika chicken and corn', slots: ['dinner', 'lunch'], prep_min: 5, cook_min: 25, time_note: 'About 12 min if the chicken is already cooked', shares_with: 'l3', items: [],
    steps: ['Season the chicken with paprika and garlic.', CHICKEN, POTATO, COB, 'Serve the chicken with the potato, corn and vegetables.', OIL],
  },
  {
    id: 'd7', name: 'Pepper omelette with beans and rice', slots: ['dinner', 'lunch'], prep_min: 8, cook_min: 12, time_note: 'With the beans and rice already cooked', items: items(['egg', 1], ['egg-whites', 200], ['white-beans', 150], ['rice', 150], ...SIDES),
    steps: ['Chop some of the pepper and soften it in part of the measured oil.', 'Whisk the egg and whites. Pour them over the pepper, cook until set, then fold.', RICE, VEG, 'Warm the beans and serve with the hot rice and the rest of the vegetables.', OIL, RICE_LATER],
  },
  { id: 's1', name: 'Apple and peanuts', slots: ['snack'], prep_min: 1, cook_min: 0, items: items(['apple', 1], ['peanuts', 20]), steps: ['Wash the apple.', 'Weigh the peanuts into a bowl.'] },
  { id: 's2', name: 'Orange and milk', slots: ['snack'], prep_min: 1, cook_min: 0, items: items(['orange', 1], ['milk', 350]), steps: ['Peel the orange.', 'Pour the milk.'] },
  { id: 's3', name: 'Grapes and milk', slots: ['snack'], prep_min: 1, cook_min: 0, items: items(['grapes', 150], ['milk', 350]), steps: ['Wash and weigh the grapes.', 'Pour the milk.'] },
]

// weekday (0 = Sunday): breakfast, snack, lunch, snack, dinner. "l1:suya" = recipe:variant.
export const STARTER_WEEK = {
  1: ['b1', 's1', 'l1', 's2', 'd1'],
  2: ['b2', 's1', 'l2', 's3', 'd2'],
  3: ['b1', 's1', 'l1:suya', 's2', 'd3'],
  4: ['b2', 's1', 'l3', 's3', 'd4'],
  5: ['b1', 's1', 'l2', 's2', 'd5'],
  6: ['b2', 's1', 'l4', 's3', 'd6'],
  0: ['b1', 's1', 'l3', 's2', 'd7'],
}

export const STARTER_TARGETS = { kcal: 2660, protein: 160 }
