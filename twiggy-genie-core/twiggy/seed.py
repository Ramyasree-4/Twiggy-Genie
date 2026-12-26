"""python seed.py restaurants.json dishes.json  (field aliases are GUESSES: verify against the dataset README)"""
import json, sys
from app import DB, Restaurant, Dish
def get(x,*keys):
    for k in keys:
        if k in x: return x[k]
    raise KeyError(f"none of {keys} in {list(x)}")
def flag(v): return v is True or str(v).lower() in ("true","yes","1")
rs,ds=(json.load(open(f)) for f in sys.argv[1:3])
with DB.begin() as s:
    for r in rs:
        c=get(r,"cuisine","cuisines")
        s.merge(Restaurant(id=str(get(r,"id","restaurant_id")),name=get(r,"name"),city=get(r,"city"),cuisine=", ".join(c) if isinstance(c,list) else c,rating=float(get(r,"rating")),is_open=flag(get(r,"is_open","open")),distance_km=float(get(r,"distance_km","distance"))))
    for d in ds:
        a=d.get("allergens")
        if isinstance(a,str): a=None if a.strip().lower() in ("","unknown") else [] if a.lower()=="none" else a.replace(";",",").split(",")
        kind=str(d.get("diet") or ("veg" if flag(get(d,"is_veg","veg")) else "nonveg")).lower()
        s.merge(Dish(id=str(get(d,"id","dish_id")),restaurant_id=str(get(d,"restaurant_id")),name=get(d,"name"),description=d.get("description",""),price=float(get(d,"price")),kind={"egg":"egg","eggetarian":"egg","veg":"veg","jain":"veg"}.get(kind,"nonveg"),jain=flag(d.get("is_jain",d.get("jain"))),spice=str(d.get("spice_level","unknown")),allergens=a,prep_min=int(get(d,"prep_time_min","prep_time")),rating=float(d.get("rating",0))))
