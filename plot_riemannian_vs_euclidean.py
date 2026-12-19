"""One SPD geometry figure. Import plot_geometry(frame) or run this file.

Dependencies: numpy, scipy, plotly, matplotlib. A DataFrame or CSV path
with exactly two numeric telemetry columns may be supplied to plot_geometry.
The final non-overlapping window is treated as the anomalous window.
"""
from pathlib import Path
import numpy as np
from scipy.linalg import eigh
import plotly.graph_objects as go
from plotly.subplots import make_subplots

BG, FG, MUTED = "#0B0F19", "#E5EDF8", "#9AAAC0"
CYAN, BLUE, RED, AMBER = "#44F2E6", "#51A9FF", "#FF526F", "#FFC36A"
GRID = "#263348"


def spectral(a, fn):
    w, v = eigh((a + a.T) / 2)
    if np.any(w <= 0):
        raise ValueError("Expected a positive-definite matrix")
    return (v * fn(w)) @ v.T


def sym_exp(a):
    w, v = eigh((a + a.T) / 2)
    return (v * np.exp(w)) @ v.T


def whiten(p, a):
    q = spectral(p, lambda x: x ** -0.5)
    return q @ a @ q


def log_at(p, a):
    h = spectral(p, np.sqrt)
    return h @ spectral(whiten(p, a), np.log) @ h


def frechet(mats, tol=1e-11, max_iter=200):
    p = np.mean(mats, axis=0)
    for _ in range(max_iter):
        h = spectral(p, np.sqrt)
        step = np.mean([spectral(whiten(p, a), np.log) for a in mats], axis=0)
        if np.linalg.norm(step, "fro") < tol:
            return (p + p.T) / 2
        p = h @ sym_exp(step) @ h
        p = (p + p.T) / 2
    raise RuntimeError("Fréchet mean did not converge")


def geodesic(p, a, s):
    h = spectral(p, np.sqrt)
    return h @ sym_exp(s * spectral(whiten(p, a), np.log)) @ h


def coords(a):
    return np.array([a[0, 0], a[0, 1], a[1, 1]])


def orth(a):
    return np.array([a[0, 0], np.sqrt(2) * a[0, 1], a[1, 1]])


def unorth(v):
    return np.array([[v[0], v[1] / np.sqrt(2)], [v[1] / np.sqrt(2), v[2]]])


def synthetic():
    rng = np.random.default_rng(23)
    blocks = []
    for i in range(25):
        rho = -0.78 if i == 24 else 0.72 + rng.normal(0, 0.035)
        scale = np.exp(rng.normal(0, 0.15, 2))
        cov = np.array([[scale[0] ** 2, rho * np.prod(scale)],
                        [rho * np.prod(scale), scale[1] ** 2]])
        blocks.append(rng.multivariate_normal([0, 0], cov, size=160))
    return np.vstack(blocks), ("channel_1", "channel_2"), 160


def covariance_windows(data, window):
    mats = []
    for start in range(0, len(data) - window + 1, window):
        block = data[start:start + window]
        c = np.cov(block, rowvar=False, ddof=1)
        ridge = max(float(np.trace(c)) / 2, 1e-12) * 1e-4
        mats.append((c + c.T) / 2 + ridge * np.eye(2))
    return np.asarray(mats)


def plot_geometry(frame=None, window=160, output_dir="."):
    if frame is None:
        data, names, window = synthetic()
    else:
        if isinstance(frame, (str, Path)):
            import pandas as pd
            frame = pd.read_csv(frame)
        names = tuple(str(x) for x in getattr(frame, "columns", ("channel_1", "channel_2")))
        data = np.asarray(frame, dtype=float)
        if data.ndim != 2 or data.shape[1] != 2 or len(names) != 2:
            raise ValueError("Supply exactly two continuous columns")
        if not np.isfinite(data).all():
            raise ValueError("Telemetry must contain finite values")
    if window < 3 or len(data) < 3 * window:
        raise ValueError("Need at least two normal windows and one anomaly window")
    mats = covariance_windows(data, window)
    normal, anomaly = mats[:-1], mats[-1]
    p_euc = normal.mean(axis=0)
    p = frechet(normal)
    d_f = np.linalg.norm(anomaly - p, "fro")
    sa = spectral(whiten(p, anomaly), np.log)
    delta = np.linalg.norm(sa, "fro")
    if delta < 1e-10:
        raise ValueError("Final window must differ from the normal reference")
    loga = log_at(p, anomaly)
    chord = np.array([(1-s)*p + s*anomaly for s in np.linspace(0, 1, 100)])
    geo = np.array([geodesic(p, anomaly, s) for s in np.linspace(0, 1, 100)])
    det_e = np.linalg.det((p + anomaly) / 2)
    det_r = np.linalg.det(geodesic(p, anomaly, 0.5))
    min_eig = np.linalg.eigvalsh(mats).min()
    print(f"d_F = {d_f:.6g} | delta_R = {delta:.6g}")
    print(f"Minimum eigenvalue across windows = {min_eig:.6g}")
    print(f"Minimum eigenvalue of P_euc = {np.linalg.eigvalsh(p_euc).min():.6g}")
    print(f"Minimum eigenvalue of P_riem = {np.linalg.eigvalsh(p).min():.6g}")
    print(f"Midpoint determinants: Euclidean = {det_e:.6g} | AIRM = {det_r:.6g}")

    # A local affine slice in the ambient Sym(2) coordinates. The first
    # direction follows Log_P(anomaly); the second is Frobenius-orthogonal.
    e1 = orth(loga)
    e1 /= np.linalg.norm(e1)
    seed = np.eye(3)[np.argmin(np.abs(e1))]
    e2 = seed - (seed @ e1) * e1
    e2 /= np.linalg.norm(e2)
    radius = max(np.linalg.norm(orth(anomaly-p)), np.std([orth(x) for x in normal]), 0.1) * 0.32
    u, v = np.meshgrid(np.linspace(-radius, radius, 13), np.linspace(-radius, radius, 13))
    plane = np.array([[coords(p + unorth(i*e1 + j*e2)) for i, j in zip(ur, vr)]
                      for ur, vr in zip(u, v)])
    tangent = p + loga
    all_xyz = np.array([coords(x) for x in [*normal, anomaly, p, tangent]])
    amax = max(all_xyz[:, 0].max(), 0.1) * 1.28
    cmax = max(all_xyz[:, 2].max(), 0.1) * 1.28
    aa, cc = np.meshgrid(np.linspace(0.001, amax, 35), np.linspace(0.001, cmax, 35))
    bb = np.sqrt(aa * cc)

    # Orthonormal projection of whitened log coordinates. E1 is aligned
    # with the anomaly, so its displayed radius equals its full AIRM distance.
    w1 = orth(sa) / delta
    seed = np.eye(3)[np.argmin(np.abs(w1))]
    w2 = seed - (seed @ w1) * w1
    w2 /= np.linalg.norm(w2)
    eu = lambda x: (x[0, 0] - x[1, 1], np.sqrt(2) * x[0, 1])
    ri = lambda x: (orth(x) @ w1, orth(x) @ w2)
    flat = np.array([eu(x) for x in normal])
    tan = np.array([ri(spectral(whiten(p, x), np.log)) for x in normal])
    fa, ta = np.array(eu(anomaly)), np.array(ri(sa))
    fm, tm = np.array(eu(p)), np.zeros(2)
    fig = make_subplots(rows=2, cols=2, specs=[[{"type": "scene", "rowspan": 2}, {}],
                                               [None, {}]],
                        column_widths=[0.60, 0.40], horizontal_spacing=0.07,
                        vertical_spacing=0.19,
                        subplot_titles=("SPD cone · AIRM and local tangent slice",
                                        "Euclidean covariance projection",
                                        "Whitened log-tangent projection"))
    def scene(trace):
        fig.add_trace(trace, row=1, col=1)
    for sign in (-1, 1):
        scene(go.Surface(x=aa, y=sign*bb, z=cc, surfacecolor=np.zeros_like(aa),
                         colorscale=[[0, "#7187AC"], [1, "#7187AC"]],
                         opacity=0.12, showscale=False, hoverinfo="skip",
                         showlegend=False))
    scene(go.Surface(x=plane[:,:,0], y=plane[:,:,1], z=plane[:,:,2],
                     colorscale=[[0, "#A78BFA"], [1, "#A78BFA"]], opacity=0.38,
                     showscale=False, hoverinfo="skip", showlegend=False))
    def line3(xyz, name, color, width, dash="solid"):
        scene(go.Scatter3d(x=xyz[:,0], y=xyz[:,1], z=xyz[:,2], mode="lines",
                           name=name, line=dict(color=color, width=width, dash=dash)))
    line3(np.array([coords(x) for x in chord]), "Euclidean chord", AMBER, 5, "dash")
    xyz = np.array([coords(x) for x in geo])
    scene(go.Scatter3d(x=xyz[:,0], y=xyz[:,1], z=xyz[:,2], mode="lines",
                       line=dict(color=CYAN, width=15), opacity=0.22,
                       showlegend=False, hoverinfo="skip"))
    line3(xyz, "AIRM geodesic", CYAN, 7)
    for k in range(0, len(plane), 3):
        for edge in (plane[k], plane[:,k]):
            scene(go.Scatter3d(x=edge[:,0], y=edge[:,1], z=edge[:,2], mode="lines",
                               line=dict(color="#BDA6FF", width=1), opacity=0.45,
                               showlegend=False, hoverinfo="skip"))
    line3(np.array([coords(p), coords(tangent)]), "Log vector", "#BDA6FF", 4, "dot")
    for arr, name, color, symbol, size in [
        (normal, "Normal windows", BLUE, "circle", 4),
        ([anomaly], "Anomaly", RED, "diamond", 10),
        ([tangent], "P + Logₚ(Σₐ)", "#BDA6FF", "circle", 7)]:
        xyz = np.array([coords(x) for x in arr])
        scene(go.Scatter3d(x=xyz[:,0], y=xyz[:,1], z=xyz[:,2], mode="markers",
                           name=name, marker=dict(color=color, size=size, symbol=symbol)))
    scene(go.Scatter3d(x=[p[0,0]], y=[p[0,1]], z=[p[1,1]], mode="text",
                       text=["★"], textfont=dict(color="white", size=24), name="Fréchet mean"))
    for row, points, a, mean in [(1, flat, fa, fm), (2, tan, ta, tm)]:
        fig.add_trace(go.Scatter(x=points[:,0], y=points[:,1], mode="markers",
            marker=dict(color=BLUE, size=7), name="Normal windows", showlegend=False), row=row, col=2)
        fig.add_trace(go.Scatter(x=[a[0]], y=[a[1]], mode="markers",
            marker=dict(color=RED, size=12, symbol="diamond"), name="Anomaly",
            showlegend=False), row=row, col=2)
        fig.add_trace(go.Scatter(x=[mean[0]], y=[mean[1]], mode="markers",
            marker=dict(color="white", size=12, symbol="star"), showlegend=False), row=row, col=2)
        fig.update_xaxes(showgrid=True, gridcolor=GRID, zerolinecolor=MUTED, row=row, col=2)
        fig.update_yaxes(showgrid=True, gridcolor=GRID, zerolinecolor=MUTED, row=row, col=2)
    fig.update_xaxes(title_text=f"Var({names[0]}) − Var({names[1]})", row=1, col=2)
    fig.update_yaxes(title_text=f"√2 Cov({names[0]}, {names[1]})", row=1, col=2)
    fig.update_xaxes(title_text=f"Log projection E1 · {names[0]}, {names[1]}", row=2, col=2)
    fig.update_yaxes(title_text="Log projection E2", row=2, col=2)
    metric = f"d_F = {d_f:.4g}    δ_R = {delta:.4g}    det(mid): chord {det_e:.4g} · AIRM {det_r:.4g}"
    fig.update_layout(template="plotly_dark", paper_bgcolor=BG, plot_bgcolor=BG,
        font=dict(family="Arial, sans-serif", color=FG, size=13),
        title=dict(text="Euclidean vs. Riemannian SPD geometry<br><sup>"+metric+"</sup>", x=0.03),
        width=1450, height=850, margin=dict(l=45,r=45,t=125,b=105),
        legend=dict(orientation="h", x=0.02, y=-0.10),
        scene=dict(bgcolor=BG, xaxis=dict(title=f"a = Var({names[0]})", gridcolor=GRID),
                   yaxis=dict(title=f"b = Cov({names[0]}, {names[1]})", gridcolor=GRID),
                   zaxis=dict(title=f"c = Var({names[1]})", gridcolor=GRID),
                   camera=dict(eye=dict(x=1.55,y=1.65,z=1.15)), aspectmode="cube"))
    out = Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)
    fig.write_html(out / "riemannian_vs_euclidean.html", include_plotlyjs=True)
    save_png(out / "riemannian_vs_euclidean.png", normal, p, anomaly, tangent, plane,
             aa, bb, cc, chord, geo, flat, tan, fa, ta, fm, names, metric)
    return fig


def save_png(path, normal, p, anomaly, tangent, plane, aa, bb, cc, chord, geo,
             flat, tan, fa, ta, fm, names, metric):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.lines import Line2D
    plt.rcParams.update({"font.family":"DejaVu Sans", "font.size":10, "text.color":FG,
                         "axes.labelcolor":FG, "xtick.color":MUTED, "ytick.color":MUTED})
    fig = plt.figure(figsize=(14.5, 8.5), facecolor=BG)
    grid = fig.add_gridspec(2, 2, width_ratios=[1.5, 1], hspace=0.42, wspace=0.23,
                           left=0.045, right=0.97, top=0.81, bottom=0.15)
    ax = fig.add_subplot(grid[:,0], projection="3d", facecolor=BG)
    for sign in (-1, 1):
        ax.plot_surface(aa, sign*bb, cc, color="#7187AC", alpha=0.10, linewidth=0)
    ax.plot_surface(plane[:,:,0], plane[:,:,1], plane[:,:,2], color="#A78BFA",
                    alpha=0.32, edgecolor="#BDA6FF", linewidth=0.22)
    for seq, color, style in [(chord, AMBER, "--"), (geo, CYAN, "-")]:
        xyz = np.array([coords(x) for x in seq])
        ax.plot(*xyz.T, color=color, linestyle=style, linewidth=2.4)
    xyz = np.array([coords(x) for x in normal])
    ax.scatter(*xyz.T, color=BLUE, s=18, depthshade=False)
    for x, color, marker, size in [(p,"white","*",150),(anomaly,RED,"D",85),
                                   (tangent,"#BDA6FF","o",45)]:
        ax.scatter(*coords(x), color=color, marker=marker, s=size, depthshade=False)
    ax.plot(*np.array([coords(p), coords(tangent)]).T, color="#BDA6FF", linestyle=":")
    ax.set(xlabel=f"a = Var({names[0]})", ylabel=f"b = Cov({names[0]}, {names[1]})",
           zlabel=f"c = Var({names[1]})", title="SPD cone · AIRM and local tangent slice")
    ax.view_init(elev=23, azim=42)
    for axis in (ax.xaxis, ax.yaxis, ax.zaxis):
        axis.pane.set_facecolor(BG)
        axis._axinfo["grid"]["color"] = GRID
    for row, points, a, mean, title, xl, yl in [
        (0,flat,fa,fm,"Euclidean covariance projection",
         f"Var({names[0]}) − Var({names[1]})",f"√2 Cov({names[0]}, {names[1]})"),
        (1,tan,ta,np.zeros(2),"Whitened log-tangent projection",
         f"Log projection E1 · {names[0]}, {names[1]}","Log projection E2")]:
        axy = fig.add_subplot(grid[row,1], facecolor=BG)
        axy.scatter(*points.T, color=BLUE, s=25)
        axy.scatter(*a, color=RED, marker="D", s=75)
        axy.scatter(*mean, color="white", marker="*", s=105)
        axy.set(title=title, xlabel=xl, ylabel=yl)
        axy.grid(color=GRID, alpha=0.8)
        for spine in axy.spines.values():
            spine.set_color(GRID)
    fig.text(0.045, 0.955, "Euclidean vs. Riemannian SPD geometry", color=FG, fontsize=20, weight="bold")
    fig.text(0.045, 0.91, metric, color=MUTED, fontsize=11)
    handles = [Line2D([],[],color=BLUE,marker="o",linestyle="",label="Normal"),
               Line2D([],[],color="white",marker="*",linestyle="",label="Fréchet mean"),
               Line2D([],[],color=RED,marker="D",linestyle="",label="Anomaly"),
               Line2D([],[],color=AMBER,linestyle="--",label="Euclidean chord"),
               Line2D([],[],color=CYAN,label="AIRM geodesic"),
               Line2D([],[],color="#BDA6FF",label="Tangent slice / P + Log")]
    fig.legend(handles=handles, loc="lower center", ncol=6, frameon=False,
               labelcolor=FG, bbox_to_anchor=(0.5, 0.035))
    fig.savefig(path, dpi=300, facecolor=BG, bbox_inches="tight")
    plt.close(fig)


if __name__ == "__main__":
    plot_geometry()
