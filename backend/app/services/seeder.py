import json
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.models import (
    DocumentChunk,
    PracticeAttempt,
    PracticeQuestion,
    StudyMaterial,
    Syllabus,
    Topic,
)
from app.services.ingestion import chunk_text


STARTER_NOTES = """# Computer Science Core Study Guide

## 1. Algorithms
### 1.1 Time and Space Complexity
Asymptotic analysis measures how an algorithm's runtime and memory scale with input size n. Big-O describes the upper bound (worst-case growth), Omega describes the lower bound (best-case), and Theta describes a tight bound.
Binary search halves the search space on each comparison in a sorted array, yielding O(log n) worst-case time complexity, O(1) best-case (when the middle element matches immediately), and O(1) auxiliary space complexity iteratively (or O(log n) stack space recursively).

### 1.2 Sorting Algorithms
Merge Sort uses divide-and-conquer to split the array and merge sorted halves in O(n log n) guaranteed time across best, average, and worst cases, requiring O(n) auxiliary space. Quick Sort partitions around a pivot with O(n log n) average time, O(log n) average stack space, and O(n^2) worst case when pivots are unbalanced.

### 1.3 Searching Algorithms
Linear search inspects elements sequentially in O(n) time and works on unsorted collections. Binary search requires random access and monotonic/sorted order to achieve O(log n) time. Breadth-First Search (BFS) finds shortest paths in unweighted graphs using a queue in O(V + E), while Depth-First Search (DFS) explores paths deeply using recursion or a stack.

## 2. Data Structures
### 2.1 Arrays and Hashing
Dynamic arrays provide O(1) indexed access and amortized O(1) append, while mid-array insertion takes O(n). Hash tables map keys via a hash function to buckets for O(1) average lookup, insert, and delete, handling collisions via chaining or open addressing (O(n) worst case).

### 2.2 Trees and Graphs
Balanced Binary Search Trees (AVL, Red-Black) maintain O(log n) search, insert, and delete. Heaps support O(1) peek and O(log n) push/pop for priority queues. Graphs represent relationships using adjacency lists (O(V + E) space, ideal for sparse graphs) or adjacency matrices (O(V^2) space).

## 3. System Design
### 3.1 System Design Basics
Scalable backend architectures combine horizontal stateless app servers behind load balancers, read/write database replication, distributed caching (Redis) with cache-aside invalidation, and asynchronous message queues for decoupling heavy background jobs. Rate limiting (token bucket / sliding window) protects services from abuse.

## 4. Databases
### 4.1 Indexing and ACID Transactions
B-Tree indexes accelerate range queries and point lookups in O(log n) disk reads at the cost of write amplification. ACID properties guarantee Atomicity, Consistency, Isolation (preventing dirty/non-repeatable/phantom reads via MVCC or locks), and Durability via write-ahead logging (WAL).
"""


def seed_initial_workspace(db: Session) -> None:
    """Populate a realistic starter Computer Science workspace if the DB is empty."""
    if db.query(Syllabus).count() > 0:
        return

    now = datetime.now(timezone.utc)

    material = StudyMaterial(
        title="Computer Science Core Study Guide",
        source_type="text",
        source_ref="starter-seed",
        raw_text=STARTER_NOTES.strip(),
        summary="Core algorithms, data structures, system design, and database fundamentals.",
        chunk_count=0,
        has_embeddings=0,
    )
    db.add(material)
    db.flush()

    chunks = chunk_text(STARTER_NOTES, chunk_size=120, overlap=20)
    chunk_ids: list[int] = []
    for idx, content in enumerate(chunks):
        chunk_obj = DocumentChunk(
            material_id=material.id,
            chunk_index=idx,
            content=content,
            token_count=len(content.split()),
        )
        db.add(chunk_obj)
        db.flush()
        chunk_ids.append(chunk_obj.id)
    material.chunk_count = len(chunks)

    syllabus = Syllabus(
        title="Computer Science",
        description="Core interview & university Computer Science curriculum",
    )
    db.add(syllabus)
    db.flush()

    # Create hierarchical modules and subtopics matching the LearnMate workspace
    alg = Topic(
        syllabus_id=syllabus.id,
        code="1",
        title="Algorithms",
        description="Asymptotic complexity, sorting, and searching strategies.",
        order_index=1,
        mastery_score=78.0,
        source_material_id=material.id,
    )
    ds = Topic(
        syllabus_id=syllabus.id,
        code="2",
        title="Data Structures",
        description="Arrays, hash tables, trees, heaps, and graphs.",
        order_index=2,
        mastery_score=62.0,
        source_material_id=material.id,
    )
    sys_des = Topic(
        syllabus_id=syllabus.id,
        code="3",
        title="System Design",
        description="Scalability, caching, load balancing, and queues.",
        order_index=3,
        mastery_score=35.0,
        source_material_id=material.id,
    )
    db_mod = Topic(
        syllabus_id=syllabus.id,
        code="4",
        title="Databases",
        description="Indexing, query planning, and ACID transactions.",
        order_index=4,
        mastery_score=20.0,
        source_material_id=material.id,
    )
    db.add_all([alg, ds, sys_des, db_mod])
    db.flush()

    t_complexity = Topic(
        syllabus_id=syllabus.id,
        parent_id=alg.id,
        code="1.1",
        title="Time and Space Complexity",
        description="Big-O, Omega, Theta bounds and iterative vs recursive space tradeoffs.",
        order_index=1,
        mastery_score=84.0,
        ease_factor=2.5,
        interval_days=4,
        repetitions=2,
        next_review_at=now + timedelta(days=4),
        last_reviewed_at=now - timedelta(days=1),
        source_material_id=material.id,
    )
    t_sorting = Topic(
        syllabus_id=syllabus.id,
        parent_id=alg.id,
        code="1.2",
        title="Sorting Algorithms",
        description="Merge Sort, Quick Sort pivot choices, and stability.",
        order_index=2,
        mastery_score=76.0,
        ease_factor=2.4,
        interval_days=3,
        repetitions=1,
        next_review_at=now + timedelta(days=3),
        last_reviewed_at=now - timedelta(days=2),
        source_material_id=material.id,
    )
    t_searching = Topic(
        syllabus_id=syllabus.id,
        parent_id=alg.id,
        code="1.3",
        title="Searching Algorithms",
        description="Binary search invariants, BFS, and DFS graph traversal.",
        order_index=3,
        mastery_score=74.0,
        ease_factor=2.5,
        interval_days=5,
        repetitions=2,
        next_review_at=now + timedelta(days=5),
        last_reviewed_at=now - timedelta(days=1),
        source_material_id=material.id,
    )
    t_arrays = Topic(
        syllabus_id=syllabus.id,
        parent_id=ds.id,
        code="2.1",
        title="Arrays and Hashing",
        description="Amortized resizing, hash collisions, chaining vs open addressing.",
        order_index=1,
        mastery_score=64.0,
        ease_factor=2.2,
        interval_days=1,
        repetitions=1,
        next_review_at=now + timedelta(days=1),
        last_reviewed_at=now - timedelta(days=1),
        source_material_id=material.id,
    )
    t_trees = Topic(
        syllabus_id=syllabus.id,
        parent_id=ds.id,
        code="2.2",
        title="Trees and Graphs",
        description="Balanced BSTs, heaps, adjacency lists vs matrices.",
        order_index=2,
        mastery_score=60.0,
        ease_factor=2.3,
        interval_days=3,
        repetitions=1,
        next_review_at=now + timedelta(days=3),
        last_reviewed_at=now - timedelta(days=2),
        source_material_id=material.id,
    )
    t_sys_basics = Topic(
        syllabus_id=syllabus.id,
        parent_id=sys_des.id,
        code="3.1",
        title="System Design Basics",
        description="Load balancers, caching, replication, queues, and rate limiting.",
        order_index=1,
        mastery_score=35.0,
        ease_factor=2.5,
        interval_days=7,
        repetitions=1,
        next_review_at=now + timedelta(days=7),
        last_reviewed_at=now - timedelta(days=3),
        source_material_id=material.id,
    )
    t_db_acid = Topic(
        syllabus_id=syllabus.id,
        parent_id=db_mod.id,
        code="4.1",
        title="Indexing and ACID Transactions",
        description="B-Tree indexes, MVCC isolation levels, and write-ahead logging.",
        order_index=1,
        mastery_score=20.0,
        ease_factor=2.5,
        interval_days=1,
        repetitions=0,
        next_review_at=now,
        last_reviewed_at=None,
        source_material_id=material.id,
    )
    db.add_all([t_complexity, t_sorting, t_searching, t_arrays, t_trees, t_sys_basics, t_db_acid])
    db.flush()

    q1 = PracticeQuestion(
        topic_id=t_complexity.id,
        question_type="Conceptual",
        difficulty="Medium",
        prompt="What is the time complexity of binary search? Explain why.",
        hint="Consider how many elements remain after each comparison when the array is sorted.",
        reference_answer=(
            "Binary search runs in O(log n) worst-case and average-case time because each comparison "
            "halves the remaining search interval (n -> n/2 -> n/4 -> ... -> 1), taking at most log2(n) steps. "
            "Best-case time is O(1) if the middle element matches immediately."
        ),
        key_concepts_json=json.dumps(["O(log n)", "halving", "sorted array", "best case O(1)", "worst case"]),
        source_chunk_ids_json=json.dumps(chunk_ids[:1]),
    )
    db.add(q1)
    db.flush()

    attempt1 = PracticeAttempt(
        question_id=q1.id,
        topic_id=t_complexity.id,
        user_answer="Binary search takes O(log n) time because it halves the sorted search space at every step.",
        score=8.0,
        feedback=(
            "Great answer! You correctly identified the O(log n) time complexity and explained the halving process well. "
            "To make it even better, try to mention the O(1) best case and O(log n) worst case explicitly."
        ),
        strengths_json=json.dumps(["Identified O(log n) bound", "Explained halving mechanism"]),
        missing_concepts_json=json.dumps(["Best case O(1)", "Auxiliary space complexity"]),
        follow_up_tip="State both O(1) best case and iterative O(1) vs recursive O(log n) space.",
    )
    db.add(attempt1)
    db.commit()
