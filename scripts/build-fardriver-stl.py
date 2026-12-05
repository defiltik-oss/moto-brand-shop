"""Assemble fardriverfinal.stl for the web viewer. Requires numpy, scipy,
trimesh and fast-simplification. Pass the path to the original STL."""
import argparse
from pathlib import Path

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
import trimesh


def stations(source):
    left, right = source.edges_unique.T
    graph = coo_matrix((np.ones(len(left), dtype=np.uint8), (left, right)),
                       shape=(len(source.vertices),) * 2).tocsr()
    _, labels = connected_components(graph, directed=False)
    bounds = np.full((labels.max() + 1, 3), np.inf)
    np.minimum.at(bounds, labels, source.vertices)
    # The supplied file has four groups laid out with their backs on the bed.
    station = (bounds[:, 0] > 42).astype(int) + 2 * (bounds[:, 1] > 26)
    return station[labels[source.faces[:, 0]]]


def assemble(source):
    groups = stations(source)
    scene = trimesh.Scene()
    # XY print-bed offsets, seated position on the back half, and Z seating depth.
    for index, name, budget in [
        (0, "back-shell", 10000), (1, "finned-shell", 14000),
        (2, "rear-plate", 2500), (3, "mounting-insert", 5000),
    ]:
        mesh = trimesh.Trimesh(vertices=source.vertices, faces=source.faces[groups == index],
                               process=False)
        mesh.remove_unreferenced_vertices()
        mesh = mesh.simplify_quadric_decimation(face_count=budget)
        if index == 1:
            mesh.apply_translation([-45, 0, 0])
        else:
            if index == 2:
                mesh.apply_translation([2, -27, 7.52])
            elif index == 3:
                mesh.apply_transform([[-1, 0, 0, 70.26], [0, -1, 0, 55.8],
                                      [0, 0, 1, 5.96], [0, 0, 0, 1]])
            # Keep the bed faces a fraction apart to avoid overlapping polygons.
            mesh.apply_transform([[-1, 0, 0, 40], [0, 1, 0, 0],
                                  [0, 0, -1, -.045], [0, 0, 0, 1]])
        # Frame it at the same scale as the GTA model and put the tab below.
        mesh.apply_transform([[-1.6, 0, 0, 0], [0, -1.6, 0, 0],
                              [0, 0, 1.6, 0], [0, 0, 0, 1]])
        scene.add_geometry(mesh, node_name=name, geom_name=name)
    return scene


def mark_surfaces(tree):
    for node in tree.get("nodes", []):
        if "mesh" in node:
            node.setdefault("extras", {})["keychainSurface"] = "base"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stl", type=Path)
    args = parser.parse_args()
    scene = assemble(trimesh.load_mesh(args.stl))
    output = Path(__file__).resolve().parents[1] / "public/models/fardriver-keychain-v2.glb"
    output.write_bytes(trimesh.exchange.gltf.export_glb(scene, include_normals=True,
                                                       tree_postprocessor=mark_surfaces))
    print(f"{output.name}: {len(scene.geometry)} parts, {output.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
