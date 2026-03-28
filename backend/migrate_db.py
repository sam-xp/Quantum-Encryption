# Database migration script
# Adds shared_copy_of column to EncryptedFile table

import sqlite3
import os

db_path = os.path.join(os.path.dirname(__file__), 'database.db')

print(f"Connecting to database: {db_path}")
conn = sqlite3.connect(db_path)
cursor = conn.cursor()

try:
    # Check if column already exists
    cursor.execute("PRAGMA table_info(encrypted_files)")
    columns = [col[1] for col in cursor.fetchall()]
    
    if 'shared_copy_of' not in columns:
        print("Adding shared_copy_of column to encrypted_files table...")
        cursor.execute("""
            ALTER TABLE encrypted_files 
            ADD COLUMN shared_copy_of INTEGER 
            REFERENCES encrypted_files(id)
        """)
        conn.commit()
        print("[Success] Migration complete: shared_copy_of column added")
    else:
        print("[Success] Column already exists, no migration needed")
        
except Exception as e:
    print(f"[Error] Migration error: {str(e)}")
    conn.rollback()
finally:
    conn.close()
    print("Database connection closed")
