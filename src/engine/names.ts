/** Fictional names for players and clubs. Generated, never real clubs. */
import type { Rng } from './rng';

const FIRST = [
  'Aaron', 'Adam', 'Adrian', 'Alex', 'Alfie', 'Amir', 'Andre', 'Ben', 'Bruno', 'Callum', 'Carlos', 'Cole', 'Conor', 'Dan', 'Dario', 'David',
  'Declan', 'Diego', 'Eli', 'Emil', 'Ethan', 'Felix', 'Finn', 'Gabriel', 'George', 'Hakan', 'Harry', 'Hugo', 'Ibrahim', 'Isaac', 'Ivan', 'Jack',
  'Jakub', 'James', 'Jamal', 'Jonas', 'Jordan', 'Josh', 'Kai', 'Karim', 'Kieran', 'Kofi', 'Leo', 'Liam', 'Luca', 'Lucas', 'Luis', 'Marco',
  'Mason', 'Mateo', 'Max', 'Milan', 'Moussa', 'Nathan', 'Nico', 'Noah', 'Oliver', 'Omar', 'Oscar', 'Pablo', 'Pedro', 'Rafael', 'Reece', 'Rhys',
  'Ruben', 'Ryan', 'Sam', 'Sami', 'Sean', 'Simon', 'Stefan', 'Theo', 'Tom', 'Tomas', 'Tyler', 'Victor', 'Will', 'Yann', 'Yusuf', 'Zak',
];
const SUR_A = ['Al', 'Bar', 'Bel', 'Bran', 'Cal', 'Cor', 'Dal', 'Dun', 'El', 'Fen', 'Gar', 'Hal', 'Har', 'Kel', 'Kor', 'Lan', 'Mar', 'Mor', 'Nor', 'Os', 'Pel', 'Ram', 'Ren', 'Sal', 'Sten', 'Tor', 'Val', 'Vel', 'Wes', 'Yar'];
const SUR_B = ['by', 'dale', 'den', 'dott', 'ford', 'gate', 'ham', 'holt', 'ington', 'ley', 'lin', 'low', 'man', 'mont', 'ner', 'oni', 'ova', 'ric', 'rick', 'sen', 'ski', 'son', 'stad', 'ston', 'ter', 'ton', 'vic', 'well', 'wick', 'win'];

export const NATIONALITIES = ['ENG', 'SCO', 'WAL', 'IRL', 'FRA', 'ESP', 'POR', 'NED', 'BEL', 'GER', 'DEN', 'NOR', 'SWE', 'BRA', 'ARG', 'NGA', 'GHA', 'SEN', 'CIV', 'JPN', 'KOR', 'USA', 'CRO', 'SRB', 'POL'];

export function playerName(rng: Rng): string {
  return `${rng.pick(FIRST)} ${rng.pick(SUR_A)}${rng.pick(SUR_B)}`;
}

const TOWN_A = ['Ash', 'Black', 'Bram', 'Brook', 'Castle', 'Clay', 'Cold', 'Elm', 'Fair', 'Glen', 'Green', 'Hart', 'High', 'Kings', 'Lark', 'Long', 'Mill', 'North', 'Oak', 'Red', 'Rose', 'Stone', 'Thorn', 'Wey', 'West', 'Whit', 'Wolver', 'York'];
const TOWN_B = ['bridge', 'bury', 'combe', 'dale', 'field', 'ford', 'gate', 'ham', 'haven', 'hill', 'holm', 'mere', 'mouth', 'port', 'stead', 'ton', 'vale', 'wick', 'wood', 'worth'];
const SUFFIX = ['United', 'City', 'Athletic', 'Rovers', 'Town', 'Albion', 'Wanderers', 'FC', 'County', 'Rangers'];
const COLOURS: [string, string][] = [
  ['#c8102e', '#ffffff'], ['#1d428a', '#ffffff'], ['#00843d', '#ffffff'], ['#fdb913', '#231f20'], ['#6c1d45', '#99d6ea'], ['#132257', '#ffffff'],
  ['#ef0107', '#063672'], ['#034694', '#dba111'], ['#7a263a', '#1bb1e7'], ['#ee2737', '#000000'], ['#003090', '#fdbe11'], ['#241f20', '#ffffff'],
  ['#ffffff', '#1d1d1b'], ['#e03a3e', '#fbee23'], ['#0057b8', '#e03a3e'], ['#f58025', '#000000'], ['#38003c', '#00ff85'], ['#2d6a4f', '#f1c40f'],
  ['#8b0000', '#f5deb3'], ['#4b0082', '#ffd700'], ['#006a4e', '#000000'], ['#b5121b', '#1c1c1c'], ['#00a8e8', '#003459'], ['#3a3a3a', '#e9c46a'],
];

export function clubName(rng: Rng, used: Set<string>): { name: string; short: string; colours: { primary: string; secondary: string } } {
  for (let tries = 0; tries < 200; tries++) {
    const town = `${rng.pick(TOWN_A)}${rng.pick(TOWN_B)}`;
    const name = `${town} ${rng.pick(SUFFIX)}`;
    if (used.has(town)) continue;
    used.add(town);
    const [primary, secondary] = rng.pick(COLOURS);
    return { name, short: town.slice(0, 3).toUpperCase(), colours: { primary, secondary } };
  }
  const n = used.size + 1;
  return { name: `Club ${n}`, short: `C${n}`, colours: { primary: '#555555', secondary: '#ffffff' } };
}
