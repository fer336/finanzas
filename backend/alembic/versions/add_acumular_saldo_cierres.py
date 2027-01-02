"""add acumular_saldo to cierres_mensuales (carry the leftover into the next month)

Revision ID: add_acumular_saldo_cierres
Revises: add_cierres_mensuales
Create Date: 2027-01-02

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'add_acumular_saldo_cierres'
down_revision = 'add_cierres_mensuales'
branch_labels = None
depends_on = None


def upgrade():
    # Months closed before this option existed did not carry anything over.
    op.add_column(
        'cierres_mensuales',
        sa.Column('acumular_saldo', sa.Boolean(), nullable=False, server_default=sa.false()),
    )


def downgrade():
    op.drop_column('cierres_mensuales', 'acumular_saldo')
