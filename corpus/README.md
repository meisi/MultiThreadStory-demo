# Local pilot data

`stories.json` is a local research copy of five extracts from BRANCHES revision `c2abc5b249da802af31467f9e0af584ef8be6ddd`. It is deliberately excluded from Git. No original game code is executed.

Source: https://huggingface.co/datasets/TensorGio/BRANCHES

Citation: Giovanni Carbinatti and Wandemberg Gibaut. 2026. *BRANCHES: A Dataset and Analysis of Narrative Graphs in Visual Novels*. SBGames 2026.

The dataset licenses graph structure under CC BY-NC 4.0. Dialogue remains the work of the original game creators and is provided by the dataset for noncommercial research. The dataset license does not grant a blanket right to redistribute the story text. Review original permissions before publishing this local data.

Each story records the exact dataset revision, raw CSV SHA-256 hashes, original labels, dialogue row ids, and edge/choice CSV line numbers. Normalization retains only labels reachable from `start` through resolved static edges. Unresolved destinations are retained in metadata and raw edge records; no substitute passages or edges are invented. Choice rows remain separate even when they share a target. No facts or requirements are fabricated.

Five extracts: Beyond-the-Stars, Chairime, lategame, LA-game-project, Thrall. These are a convenience pilot, not a representative corpus of finished short stories. The last has unresolved call/screen behaviour; Chairime explicitly says to be continued. Raw source CSVs are stored in the local research-data folder to support checking and reproduction.
