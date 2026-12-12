// Jiak88 SS15 menu, as set up in its current POS (read 12 Dec 2026). Prices in RM.
// Format per category: "Name|price" lines. Modifier groups per category are a best guess and can be changed in Products.
export const JIAK88_MENU: { category: string; color: string; modifiers: string[]; items: string }[] = [
  { category: 'Coffee & Tea', color: '#92400e', modifiers: ['Beverages', 'Sugar Level', 'Coffee - Take Away'], items: `
Coffee (S)|2.60
Coffee (B)|3.20
Coffee + Cincau (B)|4.40
Coffee O (S)|2.50
Coffee O (B)|3.00
Coffee C (S)|2.60
Coffee C (B)|3.20
Teh (S)|2.60
Teh (B)|3.20
Teh + Cincau|4.40
Teh C (S)|2.60
Teh C (B)|3.20
Teh Tarik (S)|2.60
Teh Tarik (B)|3.20
Teh O (S)|2.50
Teh O (B)|3.00
Teh O Limau (B)|3.20
Ice Lemon Tea (B)|3.20
Cham (S)|2.60
Cham (B)|3.20
Cham + Cincau (B)|4.40
Cham O (S)|2.50
Cham O (B)|3.00
Cham C (S)|2.60
Cham C (B)|3.20
Nescafe (S)|3.30
Nescafe (B)|4.00
Nescafe O (S)|3.30
Nescafe O (B)|4.00
Nescafe O Limau (S)|3.50
Nescafe O Limau (B)|4.20
Nescafe C (S)|3.30
Nescafe C (B)|4.00
Milo (S)|3.30
Milo (B)|4.00
Milo O (S)|3.30
Milo O (B)|4.00
Milo C (S)|3.30
Milo C (B)|4.00
3 Layer Tea (B)|4.70
White Coffee (S)|3.30
White Coffee (B)|4.00
Neslo (S)|3.60
Neslo (B)|4.20
Kopi + Milo (S)|3.60
Kopi + Milo (B)|4.20
Hor Ka Sai (S)|3.60
Hor Ka Sai (B)|4.20
Su Su (S)|2.50
Su Su (B)|3.00
Su Su + Cincau (B)|3.60
Soya Bean|3.00
Soya Bean + Cincau (B)|4.10
Herbal Tea|2.50
Herbal Tea - Big|5.00
Barli|2.50
Barli - Big|5.00
Barli Lemon|3.00
Barli Limau|3.00
Pat Poh Tea|2.50
Pat Poh Tea Limau|3.00
Pat Poh Tea Lemon|3.00
Pat Poh Tea + Cincau|3.50
Pat Poh Milk Tea|3.00
Sugar Cane|3.00
Nestle Lemonade Lychee|4.40
Thai Green Tea|4.40
Honey Lemon|4.40
Lemon Kumquat Ice|4.40
Passion Fruit Lemonade|4.40
Limau Water|3.00
Lemon Water|3.00
Cincau|2.50` },
  { category: 'Softdrink', color: '#b91c1c', modifiers: ['Glass', 'Cup / Plastic'], items: `
100 Plus Tin|3.00
Coca Cola Tin|3.00
Ice Lemon Tea Tin|3.00
Kickapo Tin|3.00
A&W Tin|3.00
7 Up Tin|3.00
Mountain Dew Tin|3.00
Pepsi Tin - Blue|3.00
Pepsi Tin - Black|3.00
Sprite Tin|3.00
F&N Sarsi Tin|3.00
F&N Ice Cream Soda Tin|3.00
F&N Zappel Tin|3.00
F&N Strawberi Tin|3.00
F&N Orange Tin|3.00
F&N Anggur Tin|3.00
Fanta Strawberry Tin|3.00
Fanta Grape Tin|3.00
Soya Bean Tin|3.00
Winter Melon Tin|3.00
Chrysanthemum Tin|3.00
Sugar Cane Tin|3.00
Coconut - Small|6.50
Ice Jelly|4.50
Honey Aloe Vera|4.50
Ginseng Chrysanthemum|4.50
Luo Han Guo Herbal Tea|4.50
Calamansi Sour Plum|4.50
Soy Milk|5.00` },
  { category: 'Fruit Juice', color: '#c2410c', modifiers: ['Beverages', 'Sugar Level', 'Cup / Plastic'], items: `
Orange Juice|5.50
Apple Juice|5.50
Carrot Juice|5.50
Lemon Juice|5.50
Sour Plum Calamansi Juice|5.50
Pineapple Juice|5.50
Ambarella Sour Plum Juice|5.50
Honeydew Juice|5.50
Dragon Fruit Juice|5.50
Water Melon Juice|5.50
Papaya Juice|5.50
Star Fruit Juice|5.50
Tomato Juice|5.50` },
  { category: 'Mixed Juice', color: '#a16207', modifiers: ['Beverages', 'Sugar Level', 'Cup / Plastic'], items: `
Orange + Apple|7.70
Orange + Carrot|7.70
Orange + Pineapple|7.70
Apple + Carrot|7.70
Carrot + Dragon Fruit|7.70
Papaya + Carrot|7.70` },
  { category: 'Jumbo Juice', color: '#4d7c0f', modifiers: ['Beverages', 'Sugar Level', 'Cup / Plastic'], items: `
Orange Juice - Jumbo|11.50
Apple Juice - Jumbo|11.50
Carrot Juice - Jumbo|11.50
Lemon Juice - Jumbo|11.50
Sour Plum Calamansi Juice - Jumbo|11.50
Pineapple Juice - Jumbo|11.50
Ambarella Sour Plum Juice - Jumbo|11.50
Honeydew Juice - Jumbo|11.50
Dragon Fruit Juice - Jumbo|11.50
Water Melon Juice - Jumbo|11.50
Papaya Juice - Jumbo|11.50
Starfruit Juice - Jumbo|11.50` },
  { category: 'Chinese Tea Pot', color: '#15803d', modifiers: [], items: `
Tie Guan Yin (1 Person)|4.00
Tie Guan Yin (2 Person)|5.00
Tie Guan Yin (4 Person Above)|6.00
Shiang Pian (1 Person)|4.00
Shiang Pian (2 Person Above)|5.00
Shiang Pian (4 Person Above)|6.00
Chinese Puer Tea Pot (1 Person)|4.00
Chinese Puer Tea Pot (2 Person Above)|5.00
Chinese Puer Tea Pot (4 Person Above)|6.00
Yau Yee Heing (1 Person)|4.00
Yau Yee Heing (2 Person Above)|5.00
Yau Yee Heing (4 Person Above)|6.00
Tea Pot Hot Water (1 Person)|2.00
Tea Pot Hot Water (2 Person Above)|3.50
Tea Pot Hot Water (4 Person Above)|5.00` },
  { category: 'Other', color: '#475569', modifiers: [], items: `
Syrup Ice|3.00
Syrup Limau|3.20
Syrup Lemon|3.20
Syrup Bandung|3.20
Syrup Bandung Cincau|4.40
Mineral Water (S)|1.50
Mineral Water (B)|2.50
Mineral Water - Stall|2.00
Kampung Egg (2 pcs/set)|3.20
Kampung Egg (3 pcs/set)|4.80
Bread (Bakar)|2.60
Bread (Steam)|2.60
Bread (No Bakar No Steam)|2.60
Roti Bakar Kaya Freezer Butter|4.00
Roti Bakar Planta Gula|2.60
Egg on Toast|3.50
Plain Water|0.70
Chinese Tea (Small)|1.00
Chinese Tea (Big)|1.00
Chinese Tea Ice (Medium)|1.50
Chinese Tea Ice (Big)|2.00
Chinese Tea Ice (Plastic Cup)|1.50
Plain Water Ice (Plastic Cup)|1.00
Ice Batu Glass Cup|0.50
Tisu|0.50
Ice Batu Red Plastic Bag|0.50
Ice Batu Red Plastic Bag (Big)|1.00
Ice Batu Mangkok|1.00
Ice Batu Plastic|1.00
Ice Batu Big Bag|5.00
Bread (Plain)|1.80` },
  { category: 'Pau Stall', color: '#be185d', modifiers: [], items: `
Da Pau 大包|5.20
Cha Siew Pau 叉燒包|2.60
San Yuk Pau 生肉包|2.60
Red Bean Pau 豆沙包|2.60
Kaya Pau 加椰包|2.60
Glutinous Chicken Rice 糯米雞|5.20
Siew Mai 燒賣|4.00
Chicken Pau|2.60
Curry Puff 2pcs|5.90` },
  { category: 'Rojak Stall', color: '#7c2d12', modifiers: ['Rojak'], items: `
Thai Mama Mee|8.00
Thai Mama Mee (Big)|12.00
Thai Mama Mee & Drink|9.50
Thai Mama Mee & Drink (Big)|13.50
Egg|1.50
Rice (Small)|1.50
Rice (Big)|2.00
Thai Style Stewed Pork Leg Rice|13.00
Thai Style Stewed Pork Leg Rice & Drink|14.50
Fruit Rojak|7.50
Sotong Fruit Rojak|11.00
Sotong Kangkung|15.00
Tauhu Bakar|6.50
Keropok (1 pcs)|2.50
Keropok (3 pcs)|6.50
Thai BBQ Pork (3 pcs)|10.00
Pork Satay|1.80
Chicken Satay|1.30
Daging Satay|1.50
Lamb Satay|2.30
Muar Otak Otak - 5 pcs|6.50
Muar Otak Otak - 10 pcs|12.00
ABC Ice Kacang|7.00
Thai Sausage|4.50
Jumbo XL Pork Sausage|4.50
Chicken Pizza Sausage|4.50
Sausage Combo 3 pcs|9.90` },
  { category: 'Beer', color: '#ca8a04', modifiers: ['Glass'], items: `
Tiger|20.00
Tiger (3 Bottle)|53.00
Carlsberg|20.00
Carlsberg (3 Bottle)|53.00
Heineken|23.00
Heineken (3 Bottle)|60.00
Carlsberg - Smooth|20.00
Carlsberg - Smooth (3 Bottle)|53.00
Tiger - Smooth Big|20.00
Tiger - Smooth (Small)|12.00
Tiger - Smooth (3 Bottle)|53.00
Anchor|18.50
Anchor (3 Bottle)|53.00
Skol|18.50
Skol (3 Bottle)|53.00
Royal Stout|15.00
Royal Stout (3 Bottle)|30.00
Guinness Stout|23.00
Guinness Stout (3 Bottle)|60.00
Service Beer|20.00` },
  { category: 'BreakFast Set', color: '#0e7490', modifiers: [], items: `
Breakfast Set A|6.90
Breakfast Set B|5.90
Breakfast Set C|6.90
Breakfast Set D|7.50
Breakfast Set E|6.90
Breakfast Set F|5.90` },
  { category: 'Bread/Roti', color: '#854d0e', modifiers: ['Steam/Toast Bakar'], items: `
Croissant Kaya Butter|6.20
Garlic Bread|5.20
Polo Bun Butter|5.90
Polo Bun Kosong|4.90
Wholemeal Kaya Butter|4.20
Wholemeal Kosong|2.50
Croissant Kosong|4.50
Roti Kaya Butter|3.50
Roti Kosong|1.80` },
]

/** Modifier groups: name, min, max, then "Option|price" pairs. */
export const JIAK88_MODIFIERS: { name: string; min: number; max: number; options: string }[] = [
  { name: 'Beverages', min: 0, max: 0, options: 'Ice|0, Sum|0, Hot|0, Less Ice|0, More Ice|0, No Ice|0, Add Straw|0.10, No Ice No Sugar|0, Add Asam Boi|0.30, Add Lemon|0.30, Add Limau|0.30' },
  { name: 'Sugar Level', min: 0, max: 1, options: 'Less Sugar|0, Add Sugar|0.20, Kosong|0' },
  { name: 'Cup / Plastic', min: 0, max: 0, options: 'Plastic Bag|0, Plastic Cup|0.10, Paper Cup|0.20, Big Glass|0, Ekat Tepi|0, Ekat Mati|0, Close Tutup|0' },
  { name: 'Coffee - Take Away', min: 0, max: 0, options: 'Plastic Bag|0.70, Plastic Cup|0.80, Paper Cup|0.90, Ekat Tepi|0, Ekat Mati|0, Close Tutup|0' },
  { name: 'Rojak', min: 0, max: 0, options: 'Less Spicy|0, More Spicy|0, Add Keropok|2.00, No Kacang|0, More Kacang|0' },
  { name: 'Glass', min: 0, max: 1, options: 'Glass x 1|0, Glass x 2|0, Glass x 3|0, Glass x 4|0' },
  { name: 'Sausage Combo 3 pcs', min: 0, max: 3, options: 'Jumbo XL Pork Sausage|0, Thai Sausage|0, Chicken Pizza Sausage|0' },
  { name: 'Steam/Toast Bakar', min: 0, max: 1, options: 'Toast Bakar|0, Steam|0' },
]
