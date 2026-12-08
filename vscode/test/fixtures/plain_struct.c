struct point {
    int x;
    int y;
};

int norm(struct point const *p)
{
    return p->x + p->y;
}
