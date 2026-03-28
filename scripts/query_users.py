import sqlite3
import os
import sys

def main():
    repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
    db_path = os.path.join(repo_root, 'backend', 'database.db')

    if not os.path.exists(db_path):
        print(f"DB not found: {db_path}")
        sys.exit(2)

    conn = sqlite3.connect(db_path)
    cur = conn.cursor()
    try:
        cur.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
        tables = [r[0] for r in cur.fetchall()]
        print('Tables:', tables)

        # Attempt to list users
        cur.execute("SELECT COUNT(*) FROM users")
        count = cur.fetchone()[0]
        print('users_count:', count)

        cur.execute("SELECT id, username, email, created_at FROM users ORDER BY id LIMIT 50")
        rows = cur.fetchall()
        if rows:
            print('\nFirst users:')
            for r in rows:
                print(r)
        else:
            print('No user rows returned')

    except Exception as e:
        print('Error querying DB:', e)
        sys.exit(3)
    finally:
        conn.close()

if __name__ == '__main__':
    main()
