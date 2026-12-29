"""add patrimonio_items table for manually recorded assets and liabilities

Revision ID: add_patrimonio_items
Revises: None
Create Date: 2026-12-29

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = 'add_patrimonio_items'
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    """New table only: assets and liabilities the user records by hand for the net worth view."""
    op.create_table(
        'patrimonio_items',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text('gen_random_uuid()')),
        sa.Column('usuario_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('tipo', sa.String(length=10), nullable=False),
        sa.Column('nombre', sa.String(length=120), nullable=False),
        sa.Column('categoria', sa.String(length=30), nullable=False, server_default='otro'),
        sa.Column('moneda', sa.String(length=10), nullable=False, server_default='ARS'),
        sa.Column('monto', sa.Numeric(15, 2), nullable=False, server_default='0'),
        sa.Column('notas', sa.Text(), nullable=True),
        sa.Column('creado_en', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('NOW()')),
        sa.Column('actualizado_en', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('NOW()')),
        sa.ForeignKeyConstraint(['usuario_id'], ['usuarios.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.CheckConstraint("tipo IN ('activo', 'pasivo')", name='check_patrimonio_tipo'),
        sa.CheckConstraint('monto >= 0', name='check_patrimonio_monto_positive'),
    )
    op.create_index('ix_patrimonio_items_usuario_id', 'patrimonio_items', ['usuario_id'])


def downgrade():
    op.drop_index('ix_patrimonio_items_usuario_id', table_name='patrimonio_items')
    op.drop_table('patrimonio_items')
