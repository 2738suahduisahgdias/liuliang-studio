"""Load only the bundled, versioned Studio skill. No import path supplied by clients."""
import importlib.util
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]/"技能"/"liuliang-reel"
spec=importlib.util.spec_from_file_location("ll_reel_adapter",ROOT/"scripts"/"reel_adapter.py")
adapter=importlib.util.module_from_spec(spec)
spec.loader.exec_module(adapter)
product_spec=importlib.util.spec_from_file_location("ll_product_director",
    ROOT.parent/"liuliang-product-director"/"scripts"/"product_director.py")
products=importlib.util.module_from_spec(product_spec)
product_spec.loader.exec_module(products)
original=adapter.selected

def selected(ref,genre):
    if isinstance(ref,dict) and isinstance(ref.get("id"),str) and ref["id"].startswith("product/"):
        if set(ref)!={"id","version"} or type(ref["version"]) is not int or ref["version"]!=1:
            raise ValueError("请重新选择产品场景模板。")
        return products.template(ref["id"],genre)
    return original(ref,genre)

groups,recipe=adapter.groups,adapter.recipe
def validate_direction(d):
    return adapter.validate_direction(d,selected)

def render_guide(d):
    return adapter.render_guide(d,selected)
