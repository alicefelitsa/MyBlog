import beacon from "./covers/beacon.svg?no-inline";
import orbit from "./covers/orbit.svg?no-inline";
import forms from "./covers/forms.svg?no-inline";
import metro from "./covers/metro.svg?no-inline";
import cafe from "./covers/cafe.svg?no-inline";
import pond from "./covers/pond.svg?no-inline";
import film from "./covers/film.svg?no-inline";
import balloon from "./covers/balloon.svg?no-inline";

export const illustrations = { beacon, orbit, forms, metro, cafe, pond, film, balloon };

export function randomCover(posts) {
  // The admin list is date-sorted. A backdated draft may have the newest ID.
  const newest = posts.reduce((last, post) => !last || post.ID > last.ID ? post : last, null);
  const avoid = [newest?.Cover, posts[0]?.Cover, posts.find(post => post.Published)?.Cover];
  const choices = Object.keys(illustrations).filter(kind => !avoid.includes(kind));
  return choices[Math.floor(Math.random() * choices.length)];
}

export const coverLabels = {
  beacon: "落日灯塔", orbit: "太空猫", forms: "几何花", metro: "像素列车",
  cafe: "午后咖啡", pond: "锦鲤池塘", film: "胶片相机", balloon: "热气球",
  mountain: "远山", code: "电脑", flower: "花朵",
};
