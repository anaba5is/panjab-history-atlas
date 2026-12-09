# Design references

The globe, timeline and stories share one selection. A reader can start with Anandpur in 1699, rotate away, return to Punjab, and continue along the timeline. These references informed the implementation.

## Anabasis Visualizer

The globe stays in place when the narrative changes. Its regional camera, projected overlays, label placement and small-screen layout provided a starting point for the Punjab globe. The timeline and photos follow the selected event. [Live Anabasis atlas](https://anaba5is.github.io/anabasis-visualizer/) · [Anabasis design notes](https://github.com/anaba5is/anabasis-visualizer/blob/main/design-references.md)

## Ostellus Atlas

The map takes most of the viewport. Map controls stay at the edges and a lower timeline handles the date. The linked location opens near the historical region of interest. The Punjab atlas uses the same broad separation of map, tools and time, with a date field for the territorial layer. [Ostellus reference view](https://atlas.ostellus.com/en/?zoom=3&lat=34.09640095616637&lon=52.86631843590226)

## Chronas

The historical map combines territory colors, layers and a fixed timeline. The Punjab atlas gives each period its own territory key, with links to the evidence and a camera target for each area. [Chronas](https://chronas.org/) · [Chronas frontend](https://github.com/Chronasorg/chronas-frontend)

## Ancient Earth

Dragging the time slider updates a continuous globe. Events in the Punjab atlas act as stops within eras, and the globe moves with the selected place. Arrow keys step through time when the timeline has focus. [Ancient Earth at 240 million years ago](https://dinosaurpictures.org/ancient-earth#240)

## Earth Nullschool

An orthographic view keeps the outline of the Earth visible, with a compact set of overlay controls. The Punjab globe adopts that uncluttered composition and keeps its relief and historical layers aligned during rotation. [Earth Nullschool orthographic view](https://earth.nullschool.net/#current/wind/surface/level/orthographic=-65.18,2.22,388)

## The Guardian’s *Bussed Out*

Individual accounts give the large geographic pattern a human scale. The Punjab atlas opens a selected event into an illustrated account with an image credit, sources and a way back to the location. [Bussed Out](https://www.theguardian.com/us-news/ng-interactive/2017/dec/20/bussed-out-america-moves-homeless-people-country-study)

## Panjab map label hierarchy

The regional map uses five styles. The active place uses the city face with the atlas accent and medium weight. Geographic positions and dates come from the atlas data already in the project.

| Style | Treatment | Placement |
| --- | --- | --- |
| Major territory | Largest, spaced small caps in Newsreader | Within the visible polygon. |
| Local territory | Smaller Newsreader | Within the polygon or beside its sourced point. Full qualifiers belong in the territory key. |
| Range | Spaced italic Newsreader | Aligned with the range. |
| River | Italic Newsreader in the water tone | Aligned with the river, once per visible name. |
| City or active place | Small Public Sans with the dot to one side | Clear of other labels and away from the interface. |

Normalize case, spacing, apostrophes, and diacritics for duplicate detection. A river and city may share a name when their styles distinguish them. Reserve space for the active place first, then the five rivers, context cities, and territories. The initial budgets are 12 labels in regional views and 18 in local views.
